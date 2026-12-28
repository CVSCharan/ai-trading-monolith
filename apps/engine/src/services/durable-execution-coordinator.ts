import Decimal from 'decimal.js';
import type { OrderIntentRow } from '../../../api/src/db/schema';
import {
  OrderIntentService,
  type CreateOrderIntentInput,
  type ExecutionMode,
  type OrderIntentState,
} from './order-intent-service';
import { applyOrderLifecycleEvent } from './order-state-machine';
import type { SimulatedBrokerAdapter } from './simulated-broker';
import { TradingHaltedError } from './reconciliation-coordinator';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export function validateInstrumentTickAndLot(params: {
  quantity: number;
  lotSize: number;
  limitPrice?: string | null;
  tickSize: string;
}): { valid: boolean; reason?: string } {
  if (params.quantity <= 0 || params.quantity % params.lotSize !== 0) {
    return { valid: false, reason: `Quantity ${params.quantity} must be a positive multiple of lotSize ${params.lotSize}` };
  }
  if (params.limitPrice !== undefined && params.limitPrice !== null) {
    const priceDec = new Decimal(params.limitPrice);
    const tickDec = new Decimal(params.tickSize);
    if (priceDec.lte(0) || !priceDec.mod(tickDec).isZero()) {
      return { valid: false, reason: `Price ${params.limitPrice} is not aligned to instrument tickSize ${params.tickSize}` };
    }
  }
  return { valid: true };
}

/**
 * Coordinates durable pre-submission intent persistence, non-transactional broker HTTP,
 * and conservative AMBIGUOUS recovery (no blind retries).
 */
export class DurableExecutionCoordinator {
  constructor(
    private readonly intentService: OrderIntentService,
    private readonly broker: SimulatedBrokerAdapter,
  ) {}

  async submitOrder(
    input: CreateOrderIntentInput & {
      workerId: string;
      lotSize: number;
      tickSize: string;
      haltChecker?: (userId: string, mode: ExecutionMode) => Promise<{ halted: boolean; reason: string | null }>;
    },
  ): Promise<OrderIntentRow> {
    if (input.haltChecker) {
      const halt = await input.haltChecker(input.userId, input.executionMode);
      if (halt.halted) {
        throw new TradingHaltedError(`Trading halted: ${halt.reason ?? 'reconciliation/kill-switch active'}`);
      }
    }
    const check = validateInstrumentTickAndLot({
      quantity: input.quantity,
      lotSize: input.lotSize,
      limitPrice: input.limitPrice,
      tickSize: input.tickSize,
    });
    if (!check.valid) {
      throw new Error(check.reason);
    }

    const { intent, created } = await this.intentService.createOrGetIntent(input);
    if (!created && intent.state !== 'CREATED') {
      return intent;
    }

    const claimed = await this.intentService.claimIntentForSubmission({
      intentId: intent.id,
      workerId: input.workerId,
      fencingEpoch: input.fencingEpoch,
    });
    if (!claimed) {
      throw new Error(`Intent ${intent.id} is already claimed by another worker`);
    }

    const { intent: submitting } = await this.intentService.beginSubmissionAttempt({
      intentId: claimed.id,
      workerId: input.workerId,
      fencingEpoch: input.fencingEpoch,
      expectedStateVersion: claimed.stateVersion,
    });

    // External broker HTTP call MUST occur outside any open DB transaction.
    try {
      const res = await this.broker.placeOrder({
        symbol: submitting.optionSymbol,
        side: submitting.side as 'BUY' | 'SELL',
        quantity: submitting.quantity,
        orderType: submitting.orderType as 'LIMIT' | 'MARKET',
        price: submitting.limitPrice ? Number(submitting.limitPrice) : undefined,
        product: 'INTRADAY',
        clientOrderId: submitting.clientOrderId,
      });

      const event =
        res.status === 'REJECTED'
          ? ({ type: 'BROKER_REJECTED', reason: 'Broker rejected' } as const)
          : res.status === 'COMPLETE'
            ? ({ type: 'BROKER_FILLED', filledQuantity: submitting.quantity, brokerFillId: `${res.orderId}-F1` } as const)
            : ({ type: 'BROKER_ACCEPTED', brokerOrderId: res.orderId } as const);

      const transition = applyOrderLifecycleEvent({
        currentState: submitting.state as OrderIntentState,
        currentFilledQuantity: submitting.filledQuantity,
        targetQuantity: submitting.quantity,
        event,
      });

      return this.intentService.updateIntentWithFencing({
        intentId: submitting.id,
        expectedStateVersion: submitting.stateVersion,
        fencingEpoch: input.fencingEpoch,
        nextState: transition.nextState,
        brokerOrderId: res.orderId || null,
        filledQuantity: transition.nextFilledQuantity,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown broker submission error';
      return this.intentService.updateIntentWithFencing({
        intentId: submitting.id,
        expectedStateVersion: submitting.stateVersion,
        fencingEpoch: input.fencingEpoch,
        nextState: 'AMBIGUOUS',
        lastError: msg,
      });
    }
  }

  /**
   * Conservative ambiguous-submission recovery: queries broker order book by clientOrderId.
   * Never blindly retries; quarantines if still absent (accounts for eventual consistency).
   */
  async reconcileAmbiguousIntent(intent: OrderIntentRow, fencingEpoch: number): Promise<OrderIntentRow> {
    const book = await this.broker.getOrderBook();
    const match = book.find(
      (o) => o.clientOrderId === intent.clientOrderId || (intent.brokerOrderId && o.orderId === intent.brokerOrderId),
    );

    if (!match) {
      return this.intentService.updateIntentWithFencing({
        intentId: intent.id,
        expectedStateVersion: intent.stateVersion,
        fencingEpoch,
        nextState: 'QUARANTINED',
        lastError: 'Ambiguous order not yet visible in broker orderBook; quarantined (no blind retry)',
      });
    }

    const nextState: OrderIntentState =
      match.status === 'COMPLETE'
        ? 'FILLED'
        : match.status === 'REJECTED'
          ? 'REJECTED'
          : match.status === 'CANCELLED'
            ? 'CANCELLED'
            : match.filledQuantity > 0
              ? 'PARTIAL_FILL'
              : 'ACCEPTED';

    return this.intentService.updateIntentWithFencing({
      intentId: intent.id,
      expectedStateVersion: intent.stateVersion,
      fencingEpoch,
      nextState,
      brokerOrderId: match.orderId,
      filledQuantity: match.filledQuantity,
    });
  }
}
