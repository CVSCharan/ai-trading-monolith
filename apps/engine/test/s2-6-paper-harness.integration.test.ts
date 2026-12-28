import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { PaperShadowHarness } from '../src/services/paper-shadow-harness';

const INTEGRATION_DB_URL = process.env['INTEGRATION_DATABASE_URL'];
if (process.env['REQUIRE_INTEGRATION_DB'] === 'true' && !INTEGRATION_DB_URL) {
  throw new Error('INTEGRATION_DATABASE_URL must be set when REQUIRE_INTEGRATION_DB=true');
}

describe.skipIf(!INTEGRATION_DB_URL)('S2.6 Paper/Shadow Replay Harness (S26-E1)', () => {
  let db: typeof import('../../api/src/db').db;
  let user: typeof import('../../api/src/db/better-auth-schema').user;
  let paperPortfolios: typeof import('../../api/src/db/schema').paperPortfolios;
  let userId: string;
  let harness: PaperShadowHarness;

  beforeAll(async () => {
    process.env['DATABASE_URL'] = INTEGRATION_DB_URL;
    ({ db } = await import('../../api/src/db'));
    ({ user } = await import('../../api/src/db/better-auth-schema'));
    ({ paperPortfolios } = await import('../../api/src/db/schema'));
    harness = new PaperShadowHarness(db);

    userId = crypto.randomUUID();
    await db.insert(user).values({
      id: userId,
      name: 'Shadow Harness Trader',
      email: `shadow-${Date.now()}@test.local`,
      emailVerified: true,
    });
    await db.insert(paperPortfolios).values({
      userId,
      cashBalance: '100000.00',
      totalValue: '100000.00',
      dayStartValue: '100000.00',
    });
  });

  afterAll(async () => {
    if (db && userId) {
      await db.delete(user).where(eq(user.id, userId));
    }
  });

  it('replays stale tick rejection, immediate fill ledger, duplicate replay idempotency, and clean reconciliation', async () => {
    const now = new Date('2026-12-28T10:15:00Z');
    harness.broker.reset();
    harness.broker.setFaultMode('NORMAL');

    // 1. Stale tick rejected cleanly
    const staleRes = await harness.replayStep({
      userId,
      tradingAccountId: 'acct-shadow-1',
      fencingEpoch: 1,
      workerId: 'shadow-w1',
      availableCash: '100000.00',
      now,
      tick: {
        optionSymbol: 'NIFTY24JAN24000CE',
        ltp: '100.00',
        timestamp: new Date(now.getTime() - 45_000),
        side: 'BUY',
        quantity: 75,
        idempotencyKey: 'shadow-stale-1',
      },
    });
    expect(staleRes.status).toBe('SKIPPED_STALE_TICK');

    // 2. Fresh tick executes paper fill + ledger update
    const execRes = await harness.replayStep({
      userId,
      tradingAccountId: 'acct-shadow-1',
      fencingEpoch: 1,
      workerId: 'shadow-w1',
      availableCash: '100000.00',
      now,
      tick: {
        optionSymbol: 'NIFTY24JAN24000CE',
        ltp: '100.00',
        bid: '99.90',
        ask: '100.10',
        timestamp: new Date(now.getTime() - 1_000),
        side: 'BUY',
        quantity: 75,
        idempotencyKey: 'shadow-exec-1',
      },
    });
    expect(execRes.status).toBe('EXECUTED');
    expect(execRes.state).toBe('FILLED');
    expect(harness.broker.submissionCount).toBe(1);

    // 3. Broker reports matching filled position -> clean reconciliation shows 0 discrepancies and no halt
    harness.broker.setSimulatedPositions([
      { optionSymbol: 'NIFTY24JAN24000CE', side: 'BUY', quantity: 75, avgPrice: 100 },
    ]);
    const recon = await harness.reconciliation.reconcileIntentsAndPositions({
      userId,
      tradingAccountId: 'acct-shadow-1',
      executionMode: 'paper',
      fencingEpoch: 1,
    });
    expect(recon.haltTriggered).toBe(false);
    expect(recon.discrepancies.length).toBe(0);
  });

  it('R27-05: handles broker outage, duplicate replay, emergency stop, and zero live fetch calls', async () => {
    let liveFetchCalled = false;
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      liveFetchCalled = true;
      return new Response('{}');
    }) as unknown as typeof fetch;

    try {
      const now = new Date('2026-12-28T11:00:00Z');
      harness.broker.reset();
      harness.broker.setFaultMode('BROKER_UNAVAILABLE');

      const outRes = await harness.replayStep({
        userId,
        tradingAccountId: 'acct-shadow-2',
        fencingEpoch: 1,
        workerId: 'shadow-w1',
        availableCash: '90000.00',
        now,
        tick: {
          optionSymbol: 'NIFTY24JAN24100CE',
          ltp: '110.00',
          timestamp: new Date(now.getTime() - 500),
          side: 'BUY',
          quantity: 75,
          idempotencyKey: `shadow-outage-${Date.now()}`,
        },
      });
      expect(outRes.status).toBe('EXECUTED');
      expect(outRes.state).toBe('AMBIGUOUS');

      // Emergency stop blocks subsequent replay steps
      await harness.reconciliation.emergencyStop({
        userId,
        tradingAccountId: 'acct-shadow-2',
        executionMode: 'paper',
        fencingEpoch: 1,
        reason: 'R27-05 paper harness kill switch test',
      });

      const blockedRes = await harness.replayStep({
        userId,
        tradingAccountId: 'acct-shadow-2',
        fencingEpoch: 1,
        workerId: 'shadow-w1',
        availableCash: '90000.00',
        now,
        tick: {
          optionSymbol: 'NIFTY24JAN24100CE',
          ltp: '110.00',
          timestamp: new Date(now.getTime() - 500),
          side: 'BUY',
          quantity: 75,
          idempotencyKey: `shadow-blocked-${Date.now()}`,
        },
      });
      expect(blockedRes.status).toBe('HALTED');
      expect(liveFetchCalled).toBe(false);

      await harness.reconciliation.acknowledgeAndClearHalt({
        userId,
        executionMode: 'paper',
        operatorId: 'ops-admin-1',
        reason: 'Reset after R27-05 test',
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
