import { DurableExecutionCoordinator } from './durable-execution-coordinator';
import { FinancialIntegrityService, validateExposureLimits, validateMarketDataTick } from './financial-integrity';
import { OrderIntentService } from './order-intent-service';
import { ReconciliationCoordinator } from './reconciliation-coordinator';
import { SimulatedBrokerAdapter } from './simulated-broker';

export interface ReplayTick {
  optionSymbol: string;
  ltp: string;
  bid?: string;
  ask?: string;
  timestamp: Date;
  side: 'BUY' | 'SELL';
  quantity: number;
  idempotencyKey: string;
}

/**
 * Deterministic paper-only replay & validation harness (S26-E1).
 * Never touches live broker endpoints or live execution flags.
 */
export class PaperShadowHarness {
  public readonly intentService: OrderIntentService;
  public readonly broker: SimulatedBrokerAdapter;
  public readonly coordinator: DurableExecutionCoordinator;
  public readonly reconciliation: ReconciliationCoordinator;
  public readonly integrity: FinancialIntegrityService;

  constructor(private readonly db: any) {
    this.intentService = new OrderIntentService(db);
    this.broker = new SimulatedBrokerAdapter();
    this.coordinator = new DurableExecutionCoordinator(this.intentService, this.broker);
    this.reconciliation = new ReconciliationCoordinator(db, this.intentService, this.broker);
    this.integrity = new FinancialIntegrityService(db);
  }

  async replayStep(params: {
    userId: string;
    tradingAccountId: string;
    fencingEpoch: number;
    workerId: string;
    availableCash: string;
    tick: ReplayTick;
    now: Date;
  }): Promise<{ status: 'EXECUTED' | 'SKIPPED_STALE_TICK' | 'SKIPPED_EXPOSURE' | 'HALTED'; state?: string }> {
    try {
      validateMarketDataTick({
        ltp: params.tick.ltp,
        bid: params.tick.bid,
        ask: params.tick.ask,
        timestamp: params.tick.timestamp,
        now: params.now,
        maxStaleMs: 15_000,
      });
    } catch {
      return { status: 'SKIPPED_STALE_TICK' };
    }

    const halt = await this.reconciliation.isTradingHalted(params.userId, 'paper');
    if (halt.halted) {
      return { status: 'HALTED' };
    }

    try {
      validateExposureLimits({
        side: params.tick.side,
        quantity: params.tick.quantity,
        price: params.tick.ltp,
        availableCash: params.availableCash,
        currentOpenPositionsCount: 0,
        currentTotalExposure: '0',
        limits: {
          maxSingleOrderNotional: '500000',
          maxTotalExposure: '1000000',
          maxOpenPositions: 5,
        },
      });
    } catch {
      return { status: 'SKIPPED_EXPOSURE' };
    }

    const intent = await this.coordinator.submitOrder({
      userId: params.userId,
      tradingAccountId: params.tradingAccountId,
      executionMode: 'paper',
      broker: 'simulated',
      idempotencyKey: params.tick.idempotencyKey,
      optionSymbol: params.tick.optionSymbol,
      side: params.tick.side,
      quantity: params.tick.quantity,
      limitPrice: params.tick.ltp,
      fencingEpoch: params.fencingEpoch,
      workerId: params.workerId,
      lotSize: 75,
      tickSize: '0.05',
      haltChecker: (u, m) => this.reconciliation.isTradingHalted(u, m),
    });

    if (intent.state === 'ACCEPTED') {
      const fillRes = await this.integrity.recordPaperFillAtomically({
        userId: params.userId,
        intentId: intent.id,
        expectedStateVersion: intent.stateVersion,
        fencingEpoch: params.fencingEpoch,
        optionSymbol: params.tick.optionSymbol,
        side: params.tick.side,
        fillQuantity: params.tick.quantity,
        fillPrice: params.tick.ltp,
        charges: '20.00',
      });
      return { status: 'EXECUTED', state: fillRes.intent.state };
    }

    return { status: 'EXECUTED', state: intent.state };
  }
}
