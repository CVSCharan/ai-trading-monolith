import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import {
  IdempotencyConflictError,
  OrderIntentService,
  StaleFencingOrVersionError,
  canExecuteDurableLive,
} from '../src/services/order-intent-service';

const INTEGRATION_DB_URL = process.env['INTEGRATION_DATABASE_URL'];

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
});
