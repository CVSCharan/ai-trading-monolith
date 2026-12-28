import Decimal from 'decimal.js';
import { and, eq, isNull, lte, sql } from 'drizzle-orm';
import {
  auditLogs,
  orderIntents,
  paperPortfolios,
  paperPositions,
  type OrderIntentRow,
} from '../../../api/src/db/schema';
import { StaleFencingOrVersionError } from './order-intent-service';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export class MarketDataValidationError extends Error {
  readonly statusCode = 422;
  constructor(message: string) {
    super(message);
    this.name = 'MarketDataValidationError';
  }
}

export class ExposureLimitExceededError extends Error {
  readonly statusCode = 422;
  constructor(message: string) {
    super(message);
    this.name = 'ExposureLimitExceededError';
  }
}

export class InsufficientFundsError extends Error {
  readonly statusCode = 422;
  constructor(message: string) {
    super(message);
    this.name = 'InsufficientFundsError';
  }
}

export interface MarketTickInput {
  ltp: number | string;
  bid?: number | string | null;
  ask?: number | string | null;
  timestamp: Date;
  now?: Date;
  maxStaleMs?: number;
}

export interface ExposureLimitsConfig {
  maxSingleOrderNotional: string | number;
  maxTotalExposure: string | number;
  maxOpenPositions: number;
}

/**
 * Rejects stale, non-positive, NaN/Inf, or crossed market data before order evaluation.
 */
export function validateMarketDataTick(tick: MarketTickInput): { ltp: Decimal; ageMs: number } {
  const now = tick.now ?? new Date();
  const maxStaleMs = tick.maxStaleMs ?? 15_000;

  let ltp: Decimal;
  try {
    ltp = new Decimal(tick.ltp);
  } catch {
    throw new MarketDataValidationError(`Invalid LTP value: ${String(tick.ltp)}`);
  }

  if (!ltp.isFinite() || ltp.lte(0)) {
    throw new MarketDataValidationError(`LTP must be finite and > 0 (received ${ltp.toString()})`);
  }

  if (tick.bid != null && tick.ask != null) {
    const bid = new Decimal(tick.bid);
    const ask = new Decimal(tick.ask);
    if (!bid.isFinite() || !ask.isFinite() || bid.lt(0) || ask.lt(0)) {
      throw new MarketDataValidationError('Bid/ask prices must be finite and >= 0');
    }
    if (bid.gt(ask)) {
      throw new MarketDataValidationError(`Crossed quote rejected: bid ${bid.toString()} > ask ${ask.toString()}`);
    }
  }

  const ageMs = now.getTime() - tick.timestamp.getTime();
  if (!Number.isFinite(ageMs) || ageMs > maxStaleMs || ageMs < -maxStaleMs) {
    throw new MarketDataValidationError(
      `Stale or skewed market tick rejected (ageMs=${ageMs}, maxStaleMs=${maxStaleMs})`,
    );
  }

  return { ltp, ageMs };
}

/**
 * Exact Decimal exposure & cash validation prior to order submission.
 */
export function validateExposureLimits(params: {
  side: 'BUY' | 'SELL';
  quantity: number;
  price: string | number;
  availableCash: string | number;
  currentOpenPositionsCount: number;
  currentTotalExposure: string | number;
  limits: ExposureLimitsConfig;
}): { orderNotional: Decimal; projectedExposure: Decimal } {
  const qty = new Decimal(params.quantity);
  const price = new Decimal(params.price);
  if (!qty.isFinite() || qty.lte(0) || !price.isFinite() || price.lte(0)) {
    throw new ExposureLimitExceededError('Order quantity and price must be positive');
  }

  const orderNotional = qty.mul(price).toDecimalPlaces(2);
  const maxSingle = new Decimal(params.limits.maxSingleOrderNotional);
  if (orderNotional.gt(maxSingle)) {
    throw new ExposureLimitExceededError(
      `Order notional ${orderNotional.toFixed(2)} exceeds maxSingleOrderNotional ${maxSingle.toFixed(2)}`,
    );
  }

  if (params.currentOpenPositionsCount >= params.limits.maxOpenPositions && params.side === 'BUY') {
    throw new ExposureLimitExceededError(
      `Open positions count ${params.currentOpenPositionsCount} reached limit ${params.limits.maxOpenPositions}`,
    );
  }

  const projectedExposure = new Decimal(params.currentTotalExposure).plus(orderNotional).toDecimalPlaces(2);
  const maxTotal = new Decimal(params.limits.maxTotalExposure);
  if (projectedExposure.gt(maxTotal)) {
    throw new ExposureLimitExceededError(
      `Projected exposure ${projectedExposure.toFixed(2)} exceeds maxTotalExposure ${maxTotal.toFixed(2)}`,
    );
  }

  if (params.side === 'BUY') {
    const cash = new Decimal(params.availableCash);
    if (orderNotional.gt(cash)) {
      throw new InsufficientFundsError(
        `Insufficient cash: required ${orderNotional.toFixed(2)}, available ${cash.toFixed(2)}`,
      );
    }
  }

  return { orderNotional, projectedExposure };
}

export function computeDecimalWeightedAvgPrice(
  prevQty: number,
  prevAvgPrice: string | number,
  fillQty: number,
  fillPrice: string | number,
): Decimal {
  const totalQty = new Decimal(prevQty).plus(fillQty);
  if (totalQty.lte(0)) {
    return new Decimal(0);
  }
  const prevCost = new Decimal(prevQty).mul(prevAvgPrice);
  const fillCost = new Decimal(fillQty).mul(fillPrice);
  return prevCost.plus(fillCost).div(totalQty).toDecimalPlaces(4);
}

export function computeDecimalRealizedPnl(params: {
  side: 'BUY' | 'SELL';
  quantity: number;
  entryPrice: string | number;
  exitPrice: string | number;
  charges?: string | number;
}): Decimal {
  const qty = new Decimal(params.quantity);
  const entry = new Decimal(params.entryPrice);
  const exit = new Decimal(params.exitPrice);
  const charges = new Decimal(params.charges ?? 0);
  const gross =
    params.side === 'BUY'
      ? exit.minus(entry).mul(qty)
      : entry.minus(exit).mul(qty);
  return gross.minus(charges).toDecimalPlaces(2);
}

export class FinancialIntegrityService {
  constructor(private readonly db: any) {}

  /**
   * Atomically updates order_intents + paper_portfolios + paper_positions in a single Postgres TX.
   * Uses Decimal arithmetic throughout and rolls back completely on any failure.
   */
  async recordPaperFillAtomically(params: {
    userId: string;
    intentId: string;
    expectedStateVersion: number;
    fencingEpoch: number;
    optionSymbol: string;
    side: 'BUY' | 'SELL';
    fillQuantity: number;
    fillPrice: string | number;
    charges?: string | number;
    simulatePostLedgerFailure?: boolean;
  }): Promise<{ intent: OrderIntentRow; cashBalance: string }> {
    if (!Number.isInteger(params.fillQuantity) || params.fillQuantity <= 0) {
      throw new Error('fillQuantity must be a positive integer');
    }

    const fillPriceDec = new Decimal(params.fillPrice);
    const chargesDec = new Decimal(params.charges ?? 0);
    const notionalDec = fillPriceDec.mul(params.fillQuantity).toDecimalPlaces(2);

    return this.db.transaction(async (tx: any) => {
      const [intent] = (await tx
        .select()
        .from(orderIntents)
        .where(
          and(
            eq(orderIntents.id, params.intentId),
            eq(orderIntents.userId, params.userId),
            eq(orderIntents.stateVersion, params.expectedStateVersion),
            eq(orderIntents.fencingEpoch, params.fencingEpoch),
          ),
        )
        .limit(1)) as OrderIntentRow[];

      if (!intent) {
        throw new StaleFencingOrVersionError(
          `Stale version/epoch or missing intent ${params.intentId}`,
        );
      }

      const nextFilled = intent.filledQuantity + params.fillQuantity;
      if (nextFilled > intent.quantity) {
        throw new Error(
          `Over-fill rejected: ${nextFilled} exceeds intent quantity ${intent.quantity}`,
        );
      }

      const nextState = nextFilled === intent.quantity ? 'FILLED' : 'PARTIAL_FILL';
      const [updatedIntent] = (await tx
        .update(orderIntents)
        .set({
          filledQuantity: nextFilled,
          state: nextState,
          stateVersion: sql`${orderIntents.stateVersion} + 1`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(orderIntents.id, params.intentId),
            eq(orderIntents.stateVersion, params.expectedStateVersion),
            eq(orderIntents.fencingEpoch, params.fencingEpoch),
            lte(sql`${orderIntents.filledQuantity} + ${params.fillQuantity}`, orderIntents.quantity),
          ),
        )
        .returning()) as OrderIntentRow[];

      if (!updatedIntent) {
        throw new StaleFencingOrVersionError(`Concurrent modification on intent ${params.intentId}`);
      }

      const [portfolio] = await tx
        .select()
        .from(paperPortfolios)
        .where(eq(paperPortfolios.userId, params.userId))
        .limit(1);

      if (!portfolio) {
        throw new Error(`Paper portfolio not found for user ${params.userId}`);
      }

      const currentCash = new Decimal(portfolio.cashBalance);
      const nextCash =
        params.side === 'BUY'
          ? currentCash.minus(notionalDec).minus(chargesDec).toDecimalPlaces(2)
          : currentCash.plus(notionalDec).minus(chargesDec).toDecimalPlaces(2);

      if (params.side === 'BUY' && nextCash.lt(0)) {
        throw new InsufficientFundsError(
          `Insufficient portfolio cash (${currentCash.toFixed(2)}) for fill ${notionalDec.toFixed(2)}`,
        );
      }

      await tx
        .update(paperPortfolios)
        .set({
          cashBalance: nextCash.toFixed(2),
          updatedAt: new Date(),
        })
        .where(eq(paperPortfolios.id, portfolio.id));

      const [openPos] = await tx
        .select()
        .from(paperPositions)
        .where(
          and(
            eq(paperPositions.portfolioId, portfolio.id),
            eq(paperPositions.optionSymbol, params.optionSymbol),
            isNull(paperPositions.closedAt),
          ),
        )
        .limit(1);

      const positionSide: 'LONG' | 'SHORT' = params.side === 'BUY' ? 'LONG' : 'SHORT';

      if (!openPos) {
        await tx.insert(paperPositions).values({
          portfolioId: portfolio.id,
          optionSymbol: params.optionSymbol,
          side: positionSide,
          quantity: params.fillQuantity,
          avgEntryPrice: fillPriceDec.toFixed(4),
          currentPrice: fillPriceDec.toFixed(4),
        });
      } else if (openPos.side === positionSide) {
        const nextAvg = computeDecimalWeightedAvgPrice(
          openPos.quantity,
          openPos.avgEntryPrice,
          params.fillQuantity,
          fillPriceDec.toFixed(4),
        );
        await tx
          .update(paperPositions)
          .set({
            quantity: openPos.quantity + params.fillQuantity,
            avgEntryPrice: nextAvg.toFixed(4),
            currentPrice: fillPriceDec.toFixed(4),
          })
          .where(eq(paperPositions.id, openPos.id));
      } else {
        const remaining = openPos.quantity - params.fillQuantity;
        const closedQty = Math.min(openPos.quantity, params.fillQuantity);
        const realized = computeDecimalRealizedPnl({
          side: openPos.side === 'LONG' ? 'BUY' : 'SELL',
          quantity: closedQty,
          entryPrice: openPos.avgEntryPrice,
          exitPrice: fillPriceDec.toFixed(4),
          charges: chargesDec.toFixed(2),
        });
        const totalRealized = new Decimal(openPos.realizedPnl ?? 0).plus(realized);
        await tx
          .update(paperPositions)
          .set({
            quantity: Math.max(0, remaining),
            currentPrice: fillPriceDec.toFixed(4),
            realizedPnl: totalRealized.toFixed(2),
            ...(remaining <= 0 ? { closedAt: new Date(), closedReason: 'EXIT_FILL' } : {}),
          })
          .where(eq(paperPositions.id, openPos.id));
      }

      if (params.simulatePostLedgerFailure) {
        throw new Error('Simulated post-ledger failure to verify atomic rollback');
      }

      await tx.insert(auditLogs).values({
        userId: params.userId,
        action: 'PAPER_FILL_RECORDED',
        entityType: 'order_intents',
        entityId: updatedIntent.id,
        newValues: {
          optionSymbol: params.optionSymbol,
          side: params.side,
          fillQuantity: params.fillQuantity,
          fillPrice: fillPriceDec.toFixed(4),
          cashBalance: nextCash.toFixed(2),
        },
      });

      return { intent: updatedIntent, cashBalance: nextCash.toFixed(2) };
    });
  }
}
