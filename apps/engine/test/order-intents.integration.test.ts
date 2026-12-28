import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import {
  IdempotencyConflictError,
  OrderIntentService,
  StaleFencingOrVersionError,
  canExecuteDurableLive,
} from '../src/services/order-intent-service';

const INTEGRATION_DB_URL = process.env['INTEGRATION_DATABASE_URL'];
if (process.env['REQUIRE_INTEGRATION_DB'] === 'true' && !INTEGRATION_DB_URL) {
  throw new Error('INTEGRATION_DATABASE_URL must be set when REQUIRE_INTEGRATION_DB=true');
}

describe.skipIf(!INTEGRATION_DB_URL)('S2.1 Durable Order Intents Postgres Integration', () => {
  let db: typeof import('../../api/src/db').db;
  let user: typeof import('../../api/src/db/better-auth-schema').user;
  let orderIntents: typeof import('../../api/src/db/schema').orderIntents;
  let service: OrderIntentService;
  let userId: string;

  beforeAll(async () => {
    process.env['DATABASE_URL'] = INTEGRATION_DB_URL;
    ({ db } = await import('../../api/src/db'));
    ({ user } = await import('../../api/src/db/better-auth-schema'));
    ({ orderIntents } = await import('../../api/src/db/schema'));
    service = new OrderIntentService(db);

    userId = crypto.randomUUID();
    await db.insert(user).values({
      id: userId,
      name: 'S2.1 Test Trader',
      email: `s21-${Date.now()}@test.local`,
      emailVerified: true,
    });
  });

  afterAll(async () => {
    if (db && userId) {
      await db.delete(user).where(eq(user.id, userId));
    }
  });

  it('keeps USE_DURABLE_ORDER_INTENTS disabled by default and never overrides ENABLE_LIVE_TRADING=false', () => {
    expect(canExecuteDurableLive({ ENABLE_LIVE_TRADING: 'false', USE_DURABLE_ORDER_INTENTS: 'true' })).toBe(false);
    expect(canExecuteDurableLive({ ENABLE_LIVE_TRADING: 'true', USE_DURABLE_ORDER_INTENTS: 'false' })).toBe(false);
    expect(canExecuteDurableLive({ ENABLE_LIVE_TRADING: 'true', USE_DURABLE_ORDER_INTENTS: 'true' })).toBe(true);
  });

  it('handles concurrent duplicate logical requests atomically (1 created, 4 deduplicated)', async () => {
    const key = `idem-concurrent-${Date.now()}`;
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        service.createOrGetIntent({
          userId,
          tradingAccountId: 'acct-paper-1',
          executionMode: 'paper',
          broker: 'simulated',
          idempotencyKey: key,
          optionSymbol: 'NIFTY24JAN24000CE',
          side: 'BUY',
          quantity: 75,
          limitPrice: '150.0000',
          fencingEpoch: 1,
        }),
      ),
    );

    const createdCount = results.filter((r) => r.created).length;
    const uniqueIds = new Set(results.map((r) => r.intent.id));
    expect(createdCount).toBe(1);
    expect(uniqueIds.size).toBe(1);
  });

  it('rejects idempotencyKey reuse with a different canonical payload (409)', async () => {
    const key = `idem-mismatch-${Date.now()}`;
    await service.createOrGetIntent({
      userId,
      tradingAccountId: 'acct-paper-1',
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: key,
      optionSymbol: 'NIFTY24JAN24000CE',
      side: 'BUY',
      quantity: 75,
      limitPrice: '150.0000',
      fencingEpoch: 1,
    });

    await expect(
      service.createOrGetIntent({
        userId,
        tradingAccountId: 'acct-paper-1',
        executionMode: 'paper',
        broker: 'simulated',
        idempotencyKey: key,
        optionSymbol: 'NIFTY24JAN24000CE',
        side: 'BUY',
        quantity: 150, // different quantity
        limitPrice: '150.0000',
        fencingEpoch: 1,
      }),
    ).rejects.toBeInstanceOf(IdempotencyConflictError);
  });

  it('enforces atomic lease claim, submission attempt persistence, and stale fencing rejection', async () => {
    const key = `idem-lease-${Date.now()}`;
    const { intent } = await service.createOrGetIntent({
      userId,
      tradingAccountId: 'acct-paper-1',
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: key,
      optionSymbol: 'BANKNIFTY24JAN48000PE',
      side: 'SELL',
      quantity: 15,
      limitPrice: '210.5000',
      fencingEpoch: 2,
    });

    const [claimA, claimB] = await Promise.all([
      service.claimIntentForSubmission({ intentId: intent.id, workerId: 'worker-A', fencingEpoch: 2 }),
      service.claimIntentForSubmission({ intentId: intent.id, workerId: 'worker-B', fencingEpoch: 2 }),
    ]);

    const winners = [claimA, claimB].filter(Boolean);
    expect(winners.length).toBe(1);
    const claimed = winners[0]!;

    const { intent: submittingIntent, attempt } = await service.beginSubmissionAttempt({
      intentId: claimed.id,
      workerId: claimed.leaseOwner!,
      fencingEpoch: 2,
      expectedStateVersion: claimed.stateVersion,
    });
    expect(submittingIntent.state).toBe('SUBMITTING');
    expect(attempt.attemptNumber).toBe(1);

    // Stale worker / epoch must be rejected
    await expect(
      service.updateIntentWithFencing({
        intentId: submittingIntent.id,
        expectedStateVersion: submittingIntent.stateVersion,
        fencingEpoch: 1, // stale epoch
        nextState: 'ACCEPTED',
      }),
    ).rejects.toBeInstanceOf(StaleFencingOrVersionError);

    const accepted = await service.updateIntentWithFencing({
      intentId: submittingIntent.id,
      expectedStateVersion: submittingIntent.stateVersion,
      fencingEpoch: 2,
      nextState: 'ACCEPTED',
      brokerOrderId: 'SIM-ORD-1001',
    });
    expect(accepted.state).toBe('ACCEPTED');
    expect(accepted.brokerOrderId).toBe('SIM-ORD-1001');
  });

  it('R24-04: validates authoritative leader_leases epoch and rejects old leader after takeover', async () => {
    const lockKey = `leader-test-${Date.now()}`;
    const t0 = new Date('2026-12-28T09:15:00Z');
    const lease1 = await service.acquireOrRenewLeaderEpoch({
      lockKey,
      leaderHostId: 'engine-host-1',
      leaseDurationMs: 5_000,
      now: t0,
    });
    expect(lease1.fencingEpoch).toBe(1);

    const { intent } = await service.createOrGetIntent({
      userId,
      tradingAccountId: 'acct-paper-1',
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: `idem-auth-epoch-${Date.now()}`,
      optionSymbol: 'NIFTY24JAN24100CE',
      side: 'BUY',
      quantity: 50,
      limitPrice: '120.0000',
      fencingEpoch: lease1.fencingEpoch,
    });

    // Lease expires and host-2 takes over, incrementing authoritative epoch to 2
    const t1 = new Date(t0.getTime() + 10_000);
    const lease2 = await service.acquireOrRenewLeaderEpoch({
      lockKey,
      leaderHostId: 'engine-host-2',
      leaseDurationMs: 30_000,
      now: t1,
    });
    expect(lease2.fencingEpoch).toBe(2);

    // Host-1 tries to claim with old epoch=1 -> rejected by authoritative leader_leases check
    await expect(
      service.claimIntentForSubmission({
        intentId: intent.id,
        workerId: 'engine-host-1',
        fencingEpoch: 1,
        leaderLockKey: lockKey,
        now: t1,
      }),
    ).rejects.toBeInstanceOf(StaleFencingOrVersionError);

    // Host-2 with authoritative epoch=2 succeeds
    const claimed = await service.claimIntentForSubmission({
      intentId: intent.id,
      workerId: 'engine-host-2',
      fencingEpoch: 2,
      leaderLockKey: lockKey,
      now: t1,
    });
    expect(claimed?.leaseOwner).toBe('engine-host-2');
    expect(claimed?.fencingEpoch).toBe(2);
  });

  it('R24-05: enforces cross-user/account isolation and DB CHECK constraints', async () => {
    const otherUserId = crypto.randomUUID();
    await db.insert(user).values({
      id: otherUserId,
      name: 'Other Trader',
      email: `s21-other-${Date.now()}@test.local`,
      emailVerified: true,
    });

    try {
      const { intent } = await service.createOrGetIntent({
        userId,
        tradingAccountId: 'acct-paper-A',
        executionMode: 'paper',
        broker: 'simulated',
        idempotencyKey: `idem-iso-${Date.now()}`,
        optionSymbol: 'NIFTY24JAN24200CE',
        side: 'BUY',
        quantity: 25,
        limitPrice: '100.0000',
        fencingEpoch: 1,
      });

      expect(
        await service.getIntentForAccount({
          intentId: intent.id,
          userId: otherUserId,
          tradingAccountId: 'acct-paper-A',
        }),
      ).toBeNull();

      expect(
        await service.getIntentForAccount({
          intentId: intent.id,
          userId,
          tradingAccountId: 'acct-paper-B',
        }),
      ).toBeNull();

      expect(
        await service.claimIntentForSubmission({
          intentId: intent.id,
          workerId: 'rogue-worker',
          fencingEpoch: 1,
          userId: otherUserId,
        }),
      ).toBeNull();

      // DB CHECK constraint must reject invalid quantity <= 0
      await expect(
        (async () => {
          await db.insert(orderIntents).values({
            userId,
            tradingAccountId: 'acct-paper-A',
            executionMode: 'paper',
            broker: 'simulated',
            idempotencyKey: `idem-bad-qty-${Date.now()}`,
            requestFingerprint: 'a'.repeat(64),
            clientOrderId: `ord_bad_${Date.now()}`,
            optionSymbol: 'NIFTY24JAN24200CE',
            side: 'BUY',
            quantity: 0,
            correlationId: crypto.randomUUID(),
          });
        })(),
      ).rejects.toThrow();
    } finally {
      await db.delete(user).where(eq(user.id, otherUserId));
    }
  });

  it('R24-03: recovers intent across a real child-process crash mid-submission', async () => {
    const { intent } = await service.createOrGetIntent({
      userId,
      tradingAccountId: 'acct-paper-crash',
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: `idem-proc-crash-${Date.now()}`,
      optionSymbol: 'NIFTY24JAN24300PE',
      side: 'BUY',
      quantity: 50,
      limitPrice: '95.0000',
      fencingEpoch: 1,
    });

    // Spawn child Bun process that claims + begins submission attempt (SUBMITTING) and crashes (exit 1)
    const crashScript = `
      import { OrderIntentService } from './src/services/order-intent-service';
      const { db, pgClient } = await import('../api/src/db');
      const svc = new OrderIntentService(db);
      const claimed = await svc.claimIntentForSubmission({
        intentId: ${JSON.stringify(intent.id)},
        workerId: 'crashed-child-worker',
        fencingEpoch: 1,
        leaseDurationMs: 500,
      });
      await svc.beginSubmissionAttempt({
        intentId: claimed.id,
        workerId: 'crashed-child-worker',
        fencingEpoch: 1,
        expectedStateVersion: claimed.stateVersion,
      });
      await pgClient.end();
      process.exit(1);
    `;

    const child = Bun.spawnSync(['bun', '-e', crashScript], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: INTEGRATION_DB_URL! },
    });
    expect(child.exitCode).toBe(1);

    // Fresh parent worker reads persisted state from Postgres
    const [persisted] = await db
      .select()
      .from(orderIntents)
      .where(eq(orderIntents.id, intent.id))
      .limit(1);
    expect(persisted).toBeDefined();
    expect(persisted!.state).toBe('SUBMITTING');
    expect(persisted!.leaseOwner).toBe('crashed-child-worker');

    // Fresh worker resolves the ambiguous crashed attempt cleanly with fencing
    const recovered = await service.updateIntentWithFencing({
      intentId: persisted!.id,
      expectedStateVersion: persisted!.stateVersion,
      fencingEpoch: 1,
      nextState: 'QUARANTINED',
      lastError: 'Recovered after worker process crash before broker ack',
    });
    expect(recovered.state).toBe('QUARANTINED');
  });
});
