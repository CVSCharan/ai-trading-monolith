import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { OrderIntentService } from '../src/services/order-intent-service';
import { SimulatedBrokerAdapter } from '../src/services/simulated-broker';
import { DurableExecutionCoordinator } from '../src/services/durable-execution-coordinator';
import { ReconciliationCoordinator, TradingHaltedError } from '../src/services/reconciliation-coordinator';

const INTEGRATION_DB_URL = process.env['INTEGRATION_DATABASE_URL'];
if (process.env['REQUIRE_INTEGRATION_DB'] === 'true' && !INTEGRATION_DB_URL) {
  throw new Error('INTEGRATION_DATABASE_URL must be set when REQUIRE_INTEGRATION_DB=true');
}

describe.skipIf(!INTEGRATION_DB_URL)('S2.3 Continuous Reconciliation & Emergency Stop', () => {
  let db: typeof import('../../api/src/db').db;
  let user: typeof import('../../api/src/db/better-auth-schema').user;
  let strategies: typeof import('../../api/src/db/schema').strategies;
  let auditLogs: typeof import('../../api/src/db/schema').auditLogs;
  let userId: string;
  let intentService: OrderIntentService;
  let broker: SimulatedBrokerAdapter;
  let coordinator: DurableExecutionCoordinator;
  let recon: ReconciliationCoordinator;

  beforeAll(async () => {
    process.env['DATABASE_URL'] = INTEGRATION_DB_URL;
    ({ db } = await import('../../api/src/db'));
    ({ user } = await import('../../api/src/db/better-auth-schema'));
    ({ strategies, auditLogs } = await import('../../api/src/db/schema'));
    intentService = new OrderIntentService(db);
    broker = new SimulatedBrokerAdapter();
    coordinator = new DurableExecutionCoordinator(intentService, broker);
    recon = new ReconciliationCoordinator(db, intentService, broker);

    userId = crypto.randomUUID();
    await db.insert(user).values({
      id: userId,
      name: 'S2.3 Recon Trader',
      email: `s23-${Date.now()}@test.local`,
      emailVerified: true,
    });
  });

  afterAll(async () => {
    if (db && userId) {
      await db.delete(user).where(eq(user.id, userId));
    }
  });

  it('triggers trading halt on position discrepancy and clears on operator acknowledgement', async () => {
    broker.reset();
    broker.setSimulatedPositions([
      {
        optionSymbol: 'NIFTY24JAN24000CE',
        side: 'BUY',
        quantity: 75,
        avgPrice: 150,
      },
    ]);

    const summary = await recon.reconcileIntentsAndPositions({
      userId,
      tradingAccountId: 'acct-recon-1',
      executionMode: 'paper',
      fencingEpoch: 1,
    });

    expect(summary.haltTriggered).toBe(true);
    expect(summary.discrepancies.length).toBe(1);
    expect(summary.discrepancies[0]!.kind).toBe('MISSING_LOCAL_POSITION');

    const haltStatus = await recon.isTradingHalted(userId, 'paper');
    expect(haltStatus.halted).toBe(true);

    // Submitting a new order while halted must fail closed with TradingHaltedError
    await expect(
      coordinator.submitOrder({
        userId,
        tradingAccountId: 'acct-recon-1',
        executionMode: 'paper',
        broker: 'simulated',
        idempotencyKey: `s23-blocked-${Date.now()}`,
        optionSymbol: 'NIFTY24JAN24000CE',
        side: 'BUY',
        quantity: 75,
        limitPrice: '150.0000',
        fencingEpoch: 1,
        workerId: 'w-recon',
        lotSize: 75,
        tickSize: '0.05',
        haltChecker: (uid, mode) => recon.isTradingHalted(uid, mode),
      }),
    ).rejects.toBeInstanceOf(TradingHaltedError);

    await recon.acknowledgeAndClearHalt({
      userId,
      executionMode: 'paper',
      operatorId: 'ops-admin-1',
      reason: 'Verified manual position adjustment',
    });

    const cleared = await recon.isTradingHalted(userId, 'paper');
    expect(cleared.halted).toBe(false);
  });

  it('emergencyStop cancels open broker orders, cancels intents, disables active strategies, and audits', async () => {
    broker.reset();
    broker.setFaultMode('NORMAL');

    const [strat] = await db
      .insert(strategies)
      .values({
        userId,
        name: 'S2.3 Emergency Test Strategy',
        underlyingSymbol: 'NIFTY',
        timeframe: '5m',
        entryStartTime: '09:30:00',
        entryEndTime: '14:30:00',
        executionMode: 'ATM_BUY',
        isActive: true,
      })
      .returning();

    const accepted = await coordinator.submitOrder({
      userId,
      tradingAccountId: 'acct-recon-2',
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: `s23-stop-${Date.now()}`,
      optionSymbol: 'NIFTY24JAN24500CE',
      side: 'BUY',
      quantity: 75,
      limitPrice: '110.0000',
      fencingEpoch: 1,
      workerId: 'w-recon',
      lotSize: 75,
      tickSize: '0.05',
    });
    expect(accepted.state).toBe('ACCEPTED');

    const stopRes = await recon.emergencyStop({
      userId,
      tradingAccountId: 'acct-recon-2',
      executionMode: 'paper',
      fencingEpoch: 1,
      reason: 'Operator kill switch test',
    });

    expect(stopRes.cancelledBrokerOrders).toBe(1);
    expect(stopRes.failedBrokerCancels).toBe(0);
    expect(stopRes.cancelledIntents).toBe(1);
    expect(stopRes.cancelRequestedIntents).toBe(0);
    expect(stopRes.disabledStrategies).toBe(1);
    expect(stopRes.haltPersisted).toBe(true);

    // R25-04: Restart persistence — a brand-new ReconciliationCoordinator instance reads the persisted halt
    const freshReconAfterRestart = new ReconciliationCoordinator(db, intentService, broker);
    const persistedHalt = await freshReconAfterRestart.isTradingHalted(userId, 'paper');
    expect(persistedHalt.halted).toBe(true);

    await expect(
      coordinator.submitOrder({
        userId,
        tradingAccountId: 'acct-recon-2',
        executionMode: 'paper',
        broker: 'simulated',
        idempotencyKey: `s23-post-stop-blocked-${Date.now()}`,
        optionSymbol: 'NIFTY24JAN24500CE',
        side: 'BUY',
        quantity: 75,
        limitPrice: '110.0000',
        fencingEpoch: 1,
        workerId: 'w-recon',
        lotSize: 75,
        tickSize: '0.05',
        haltChecker: (uid, mode) => freshReconAfterRestart.isTradingHalted(uid, mode),
      }),
    ).rejects.toBeInstanceOf(TradingHaltedError);

    const [updatedStrat] = await db
      .select()
      .from(strategies)
      .where(eq(strategies.id, strat!.id))
      .limit(1);
    expect(updatedStrat?.isActive).toBe(false);

    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.userId, userId));
    expect(logs.some((l) => l.action === 'EMERGENCY_STOP_EXECUTED')).toBe(true);

    await recon.acknowledgeAndClearHalt({
      userId,
      executionMode: 'paper',
      operatorId: 'ops-admin-1',
      reason: 'Reset after emergency stop test',
    });
  });

  it('R25-04: does not falsely mark intent CANCELLED when broker cancelOrder fails', async () => {
    broker.reset();
    broker.setFaultMode('NORMAL');

    const accepted = await coordinator.submitOrder({
      userId,
      tradingAccountId: 'acct-recon-failcancel',
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: `s23-failcancel-${Date.now()}`,
      optionSymbol: 'NIFTY24JAN24600CE',
      side: 'BUY',
      quantity: 75,
      limitPrice: '115.0000',
      fencingEpoch: 1,
      workerId: 'w-recon',
      lotSize: 75,
      tickSize: '0.05',
    });

    const failingBroker = {
      getOrderBook: () => broker.getOrderBook(),
      getPositions: () => broker.getPositions(),
      cancelOrder: async () => false,
    };
    const reconWithFail = new ReconciliationCoordinator(db, intentService, failingBroker);

    const res = await reconWithFail.emergencyStop({
      userId,
      tradingAccountId: 'acct-recon-failcancel',
      executionMode: 'paper',
      fencingEpoch: 1,
      reason: 'Simulated broker cancel failure',
    });

    expect(res.cancelledBrokerOrders).toBe(0);
    expect(res.failedBrokerCancels).toBe(1);
    expect(res.cancelledIntents).toBe(0);
    expect(res.cancelRequestedIntents).toBe(1);

    const row = await intentService.getIntentForAccount({
      intentId: accepted.id,
      userId,
      tradingAccountId: 'acct-recon-failcancel',
    });
    expect(row?.state).toBe('CANCEL_REQUESTED');

    await reconWithFail.acknowledgeAndClearHalt({
      userId,
      executionMode: 'paper',
      operatorId: 'ops-admin-1',
      reason: 'Reset after failed-cancel test',
    });
  });
});
