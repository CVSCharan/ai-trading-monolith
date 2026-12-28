import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { OrderIntentService } from '../src/services/order-intent-service';
import { SimulatedBrokerAdapter } from '../src/services/simulated-broker';
import { DurableExecutionCoordinator } from '../src/services/durable-execution-coordinator';

const INTEGRATION_DB_URL = process.env['INTEGRATION_DATABASE_URL'];
if (process.env['REQUIRE_INTEGRATION_DB'] === 'true' && !INTEGRATION_DB_URL) {
  throw new Error('INTEGRATION_DATABASE_URL must be set when REQUIRE_INTEGRATION_DB=true');
}

describe.skipIf(!INTEGRATION_DB_URL)('S2.1/S2.2 Deterministic Fault-Injection Matrix', () => {
  let db: typeof import('../../api/src/db').db;
  let user: typeof import('../../api/src/db/better-auth-schema').user;
  let userId: string;
  let intentService: OrderIntentService;
  let broker: SimulatedBrokerAdapter;
  let coordinator: DurableExecutionCoordinator;

  beforeAll(async () => {
    process.env['DATABASE_URL'] = INTEGRATION_DB_URL;
    ({ db } = await import('../../api/src/db'));
    ({ user } = await import('../../api/src/db/better-auth-schema'));
    intentService = new OrderIntentService(db);
    broker = new SimulatedBrokerAdapter();
    coordinator = new DurableExecutionCoordinator(intentService, broker);

    userId = crypto.randomUUID();
    await db.insert(user).values({
      id: userId,
      name: 'S2.2 Fault Trader',
      email: `s22-${Date.now()}@test.local`,
      emailVerified: true,
    });
  });

  afterAll(async () => {
    if (db && userId) {
      await db.delete(user).where(eq(user.id, userId));
    }
  });

  it('handles immediate fill and prevents duplicate submission on retry', async () => {
    broker.reset();
    broker.setFaultMode('IMMEDIATE_FILL');
    const key = `fi-imm-${Date.now()}`;

    const first = await coordinator.submitOrder({
      userId,
      tradingAccountId: 'acct-sim-1',
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: key,
      optionSymbol: 'NIFTY24JAN24000CE',
      side: 'BUY',
      quantity: 75,
      limitPrice: '150.0500',
      fencingEpoch: 1,
      workerId: 'w1',
      lotSize: 75,
      tickSize: '0.05',
    });
    expect(first.state).toBe('FILLED');
    expect(first.filledQuantity).toBe(75);
    expect(broker.submissionCount).toBe(1);

    const retry = await coordinator.submitOrder({
      userId,
      tradingAccountId: 'acct-sim-1',
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: key,
      optionSymbol: 'NIFTY24JAN24000CE',
      side: 'BUY',
      quantity: 75,
      limitPrice: '150.0500',
      fencingEpoch: 1,
      workerId: 'w1',
      lotSize: 75,
      tickSize: '0.05',
    });
    expect(retry.id).toBe(first.id);
    expect(broker.submissionCount).toBe(1); // zero duplicate broker submissions
  });

  it('marks TIMEOUT_AFTER_ACCEPT as AMBIGUOUS and resolves via orderBook without blind retry', async () => {
    broker.reset();
    broker.setFaultMode('TIMEOUT_AFTER_ACCEPT');
    const key = `fi-timeout-after-${Date.now()}`;

    const ambiguous = await coordinator.submitOrder({
      userId,
      tradingAccountId: 'acct-sim-1',
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: key,
      optionSymbol: 'NIFTY24JAN24000PE',
      side: 'BUY',
      quantity: 75,
      limitPrice: '120.0000',
      fencingEpoch: 1,
      workerId: 'w1',
      lotSize: 75,
      tickSize: '0.05',
    });
    expect(ambiguous.state).toBe('AMBIGUOUS');
    expect(broker.submissionCount).toBe(1);

    const resolved = await coordinator.reconcileAmbiguousIntent(ambiguous, 1);
    expect(resolved.state).toBe('ACCEPTED');
    expect(resolved.brokerOrderId).toBe('SIM-1');
    expect(broker.submissionCount).toBe(1);
  });

  it('quarantines TIMEOUT_BEFORE_ACCEPT and EVENTUAL_CONSISTENCY_DELAY without blind retry', async () => {
    broker.reset();
    broker.setFaultMode('TIMEOUT_BEFORE_ACCEPT');
    const key = `fi-timeout-before-${Date.now()}`;

    const ambiguous = await coordinator.submitOrder({
      userId,
      tradingAccountId: 'acct-sim-1',
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: key,
      optionSymbol: 'BANKNIFTY24JAN48000CE',
      side: 'SELL',
      quantity: 15,
      limitPrice: '200.0500',
      fencingEpoch: 1,
      workerId: 'w1',
      lotSize: 15,
      tickSize: '0.05',
    });
    expect(ambiguous.state).toBe('AMBIGUOUS');

    const quarantined = await coordinator.reconcileAmbiguousIntent(ambiguous, 1);
    expect(quarantined.state).toBe('QUARANTINED');
    expect(broker.submissionCount).toBe(1);
  });

  it('marks BROKER_UNAVAILABLE and REJECT cleanly without crashing', async () => {
    broker.reset();
    broker.setFaultMode('BROKER_UNAVAILABLE');
    const unavail = await coordinator.submitOrder({
      userId,
      tradingAccountId: 'acct-sim-1',
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: `fi-unavail-${Date.now()}`,
      optionSymbol: 'NIFTY24JAN24000CE',
      side: 'BUY',
      quantity: 75,
      limitPrice: '100.0000',
      fencingEpoch: 1,
      workerId: 'w1',
      lotSize: 75,
      tickSize: '0.05',
    });
    expect(unavail.state).toBe('AMBIGUOUS');

    broker.setFaultMode('REJECT');
    const rejected = await coordinator.submitOrder({
      userId,
      tradingAccountId: 'acct-sim-1',
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: `fi-reject-${Date.now()}`,
      optionSymbol: 'NIFTY24JAN24000CE',
      side: 'BUY',
      quantity: 75,
      limitPrice: '100.0000',
      fencingEpoch: 1,
      workerId: 'w1',
      lotSize: 75,
      tickSize: '0.05',
    });
    expect(rejected.state).toBe('REJECTED');
  });

  it('R24-06: recovers QUARANTINED intent -> ACCEPTED once eventual-consistency delay clears', async () => {
    broker.reset();
    broker.setFaultMode('EVENTUAL_CONSISTENCY_DELAY');
    const created = await coordinator.submitOrder({
      userId,
      tradingAccountId: 'acct-sim-1',
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: `fi-eventual-${Date.now()}`,
      optionSymbol: 'NIFTY24JAN24000CE',
      side: 'BUY',
      quantity: 75,
      limitPrice: '130.0000',
      fencingEpoch: 1,
      workerId: 'w1',
      lotSize: 75,
      tickSize: '0.05',
    });
    expect(broker.submissionCount).toBe(1);

    // Simulate worker marking intent AMBIGUOUS before visibility caught up
    const ambiguous = await intentService.updateIntentWithFencing({
      intentId: created.id,
      expectedStateVersion: created.stateVersion,
      fencingEpoch: 1,
      nextState: 'AMBIGUOUS',
      lastError: 'Simulated post-submit ambiguity during eventual consistency window',
    });

    // Poll 1: not yet visible -> QUARANTINED
    const quarantined = await coordinator.reconcileAmbiguousIntent(ambiguous, 1);
    expect(quarantined.state).toBe('QUARANTINED');

    // Poll 2: order now visible in broker orderBook -> recovers QUARANTINED -> ACCEPTED with 0 duplicate submissions
    const recovered = await coordinator.reconcileAmbiguousIntent(quarantined, 1);
    expect(recovered.state).toBe('ACCEPTED');
    expect(recovered.brokerOrderId).toBe('SIM-1');
    expect(broker.submissionCount).toBe(1);
  });
});
