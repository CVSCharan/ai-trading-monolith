import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { OrderIntentService, StaleFencingOrVersionError } from '../src/services/order-intent-service';
import {
  ExposureLimitExceededError,
  FinancialIntegrityService,
  InsufficientFundsError,
  MarketDataValidationError,
  computeDecimalRealizedPnl,
  computeDecimalWeightedAvgPrice,
  validateExposureLimits,
  validateMarketDataTick,
} from '../src/services/financial-integrity';

const INTEGRATION_DB_URL = process.env['INTEGRATION_DATABASE_URL'];
if (process.env['REQUIRE_INTEGRATION_DB'] === 'true' && !INTEGRATION_DB_URL) {
  throw new Error('INTEGRATION_DATABASE_URL must be set when REQUIRE_INTEGRATION_DB=true');
}

describe('S2.4 Decimal Arithmetic & Market Data Guards', () => {
  it('computes exact Decimal weighted average and realized P&L without float drift', () => {
    const avg = computeDecimalWeightedAvgPrice(75, '100.10', 75, '100.20');
    expect(avg.toFixed(4)).toBe('100.1500');

    const pnl = computeDecimalRealizedPnl({
      side: 'BUY',
      quantity: 75,
      entryPrice: '100.10',
      exitPrice: '100.30',
      charges: '12.50',
    });
    expect(pnl.toFixed(2)).toBe('2.50');
  });

  it('rejects stale, invalid, or crossed market data ticks', () => {
    const now = new Date('2026-12-28T10:00:00Z');
    expect(() =>
      validateMarketDataTick({
        ltp: 150.25,
        bid: 150.2,
        ask: 150.3,
        timestamp: new Date(now.getTime() - 2_000),
        now,
        maxStaleMs: 15_000,
      }),
    ).not.toThrow();

    expect(() =>
      validateMarketDataTick({
        ltp: 150.25,
        timestamp: new Date(now.getTime() - 30_000),
        now,
        maxStaleMs: 15_000,
      }),
    ).toThrow(MarketDataValidationError);

    expect(() =>
      validateMarketDataTick({
        ltp: -5,
        timestamp: now,
        now,
      }),
    ).toThrow(MarketDataValidationError);

    expect(() =>
      validateMarketDataTick({
        ltp: 150,
        bid: 151,
        ask: 150,
        timestamp: now,
        now,
      }),
    ).toThrow(MarketDataValidationError);
  });

  it('enforces single-order notional, max open positions, total exposure, and cash limits', () => {
    expect(() =>
      validateExposureLimits({
        side: 'BUY',
        quantity: 75,
        price: '1000.00',
        availableCash: '500000.00',
        currentOpenPositionsCount: 1,
        currentTotalExposure: '0.00',
        limits: {
          maxSingleOrderNotional: '50000.00',
          maxTotalExposure: '200000.00',
          maxOpenPositions: 5,
        },
      }),
    ).toThrow(ExposureLimitExceededError);

    expect(() =>
      validateExposureLimits({
        side: 'BUY',
        quantity: 75,
        price: '100.00',
        availableCash: '5000.00',
        currentOpenPositionsCount: 1,
        currentTotalExposure: '0.00',
        limits: {
          maxSingleOrderNotional: '50000.00',
          maxTotalExposure: '200000.00',
          maxOpenPositions: 5,
        },
      }),
    ).toThrow(InsufficientFundsError);
  });
});

describe.skipIf(!INTEGRATION_DB_URL)('S2.4 Atomic Fill Ledger Postgres Integration', () => {
  let db: typeof import('../../api/src/db').db;
  let user: typeof import('../../api/src/db/better-auth-schema').user;
  let paperPortfolios: typeof import('../../api/src/db/schema').paperPortfolios;
  let paperPositions: typeof import('../../api/src/db/schema').paperPositions;
  let orderIntents: typeof import('../../api/src/db/schema').orderIntents;
  let userId: string;
  let intentService: OrderIntentService;
  let integrity: FinancialIntegrityService;

  beforeAll(async () => {
    process.env['DATABASE_URL'] = INTEGRATION_DB_URL;
    ({ db } = await import('../../api/src/db'));
    ({ user } = await import('../../api/src/db/better-auth-schema'));
    ({ paperPortfolios, paperPositions, orderIntents } = await import('../../api/src/db/schema'));
    intentService = new OrderIntentService(db);
    integrity = new FinancialIntegrityService(db);

    userId = crypto.randomUUID();
    await db.insert(user).values({
      id: userId,
      name: 'S2.4 Financial Trader',
      email: `s24-${Date.now()}@test.local`,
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

  it('commits intent, portfolio cash, and position atomically and rolls back completely on failure', async () => {
    const { intent } = await intentService.createOrGetIntent({
      userId,
      tradingAccountId: 'acct-fin-1',
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: `s24-fill-${Date.now()}`,
      optionSymbol: 'NIFTY24JAN24000CE',
      side: 'BUY',
      quantity: 75,
      limitPrice: '100.0000',
      fencingEpoch: 1,
    });

    const accepted = await intentService.updateIntentWithFencing({
      intentId: intent.id,
      expectedStateVersion: intent.stateVersion,
      fencingEpoch: 1,
      nextState: 'ACCEPTED',
      brokerOrderId: 'SIM-FIN-1',
    });

    // Fault injection: simulate crash right after ledger/position updates -> must roll back everything
    await expect(
      integrity.recordPaperFillAtomically({
        userId,
        intentId: accepted.id,
        expectedStateVersion: accepted.stateVersion,
        fencingEpoch: 1,
        optionSymbol: 'NIFTY24JAN24000CE',
        side: 'BUY',
        fillQuantity: 75,
        fillPrice: '100.0000',
        charges: '20.00',
        simulatePostLedgerFailure: true,
      }),
    ).rejects.toThrow('Simulated post-ledger failure');

    // Verify zero partial mutations after rollback
    const [afterRollbackPortfolio] = await db
      .select()
      .from(paperPortfolios)
      .where(eq(paperPortfolios.userId, userId))
      .limit(1);
    expect(afterRollbackPortfolio?.cashBalance).toBe('100000.00');

    const [afterRollbackIntent] = await db
      .select()
      .from(orderIntents)
      .where(eq(orderIntents.id, accepted.id))
      .limit(1);
    expect(afterRollbackIntent?.state).toBe('ACCEPTED');
    expect(afterRollbackIntent?.filledQuantity).toBe(0);

    // Clean atomic fill succeeds
    const res = await integrity.recordPaperFillAtomically({
      userId,
      intentId: accepted.id,
      expectedStateVersion: accepted.stateVersion,
      fencingEpoch: 1,
      optionSymbol: 'NIFTY24JAN24000CE',
      side: 'BUY',
      fillQuantity: 75,
      fillPrice: '100.0000',
      charges: '20.00',
    });

    expect(res.intent.state).toBe('FILLED');
    expect(res.intent.filledQuantity).toBe(75);
    expect(res.cashBalance).toBe('92480.00'); // 100000 - (75 * 100) - 20

    const [portfolio] = await db
      .select()
      .from(paperPortfolios)
      .where(eq(paperPortfolios.userId, userId))
      .limit(1);
    expect(portfolio?.cashBalance).toBe('92480.00');

    const positions = await db
      .select()
      .from(paperPositions)
      .where(eq(paperPositions.portfolioId, portfolio!.id));
    expect(positions.length).toBe(1);
    expect(positions[0]?.quantity).toBe(75);
    expect(positions[0]?.avgEntryPrice).toBe('100.0000');
  });

  it('R25-05: handles partial fills with Decimal avg price and rejects duplicate fill replay', async () => {
    const { intent } = await intentService.createOrGetIntent({
      userId,
      tradingAccountId: 'acct-fin-2',
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: `s24-partial-${Date.now()}`,
      optionSymbol: 'BANKNIFTY24JAN48000CE',
      side: 'BUY',
      quantity: 30,
      limitPrice: '200.0000',
      fencingEpoch: 1,
    });

    const accepted = await intentService.updateIntentWithFencing({
      intentId: intent.id,
      expectedStateVersion: intent.stateVersion,
      fencingEpoch: 1,
      nextState: 'ACCEPTED',
      brokerOrderId: 'SIM-FIN-PARTIAL',
    });

    // Partial fill 1: 10 @ 200.10
    const p1 = await integrity.recordPaperFillAtomically({
      userId,
      intentId: accepted.id,
      expectedStateVersion: accepted.stateVersion,
      fencingEpoch: 1,
      optionSymbol: 'BANKNIFTY24JAN48000CE',
      side: 'BUY',
      fillQuantity: 10,
      fillPrice: '200.1000',
      charges: '10.00',
    });
    expect(p1.intent.state).toBe('PARTIAL_FILL');
    expect(p1.intent.filledQuantity).toBe(10);

    // Duplicate replay with stale expectedStateVersion must be rejected without double-debiting
    await expect(
      integrity.recordPaperFillAtomically({
        userId,
        intentId: accepted.id,
        expectedStateVersion: accepted.stateVersion,
        fencingEpoch: 1,
        optionSymbol: 'BANKNIFTY24JAN48000CE',
        side: 'BUY',
        fillQuantity: 10,
        fillPrice: '200.1000',
        charges: '10.00',
      }),
    ).rejects.toBeInstanceOf(StaleFencingOrVersionError);

    // Partial fill 2: remaining 20 @ 200.40 -> weighted avg = (10*200.10 + 20*200.40)/30 = 200.3000
    const p2 = await integrity.recordPaperFillAtomically({
      userId,
      intentId: p1.intent.id,
      expectedStateVersion: p1.intent.stateVersion,
      fencingEpoch: 1,
      optionSymbol: 'BANKNIFTY24JAN48000CE',
      side: 'BUY',
      fillQuantity: 20,
      fillPrice: '200.4000',
      charges: '10.00',
    });
    expect(p2.intent.state).toBe('FILLED');
    expect(p2.intent.filledQuantity).toBe(30);

    const [portfolio] = await db
      .select()
      .from(paperPortfolios)
      .where(eq(paperPortfolios.userId, userId))
      .limit(1);
    const positions = await db
      .select()
      .from(paperPositions)
      .where(eq(paperPositions.portfolioId, portfolio!.id));
    const bnPos = positions.find((p) => p.optionSymbol === 'BANKNIFTY24JAN48000CE');
    expect(bnPos?.quantity).toBe(30);
    expect(bnPos?.avgEntryPrice).toBe('200.3000');
  });
});
