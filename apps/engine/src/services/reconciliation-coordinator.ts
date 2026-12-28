import { and, eq, inArray, isNull } from 'drizzle-orm';
import {
  auditLogs,
  livePositions,
  orderIntents,
  paperPortfolios,
  paperPositions,
  reconciliationState,
  strategies,
  type OrderIntentRow,
} from '../../../api/src/db/schema';
import type { ExecutionMode, OrderIntentService, OrderIntentState } from './order-intent-service';
import type { SimulatedBrokerAdapter, SimulatedBrokerPosition } from './simulated-broker';

export type DiscrepancyKind =
  | 'MISSING_LOCAL_POSITION'
  | 'MISSING_BROKER_POSITION'
  | 'QUANTITY_MISMATCH'
  | 'SIDE_MISMATCH'
  | 'QUARANTINED_INTENT';

export interface PositionDiscrepancy {
  kind: DiscrepancyKind;
  optionSymbol: string;
  localSide?: string;
  localQuantity?: number;
  brokerSide?: string;
  brokerQuantity?: number;
  detail: string;
}

export interface ReconciliationSummary {
  reconciledIntents: number;
  quarantinedIntents: number;
  discrepancies: PositionDiscrepancy[];
  haltTriggered: boolean;
  haltReason: string | null;
}

export interface EmergencyStopResult {
  cancelledBrokerOrders: number;
  failedBrokerCancels: number;
  cancelledIntents: number;
  cancelRequestedIntents: number;
  openPositionsRemaining: number;
  disabledStrategies: number;
  haltPersisted: boolean;
}

export class TradingHaltedError extends Error {
  readonly statusCode = 423;
  constructor(message: string) {
    super(message);
    this.name = 'TradingHaltedError';
  }
}

interface PersistedHaltMarker {
  type: 'TRADING_HALT';
  active: boolean;
  reason: string;
  updatedAt: string;
  operatorId?: string;
}

export class ReconciliationCoordinator {
  constructor(
    private readonly db: any,
    private readonly intentService: OrderIntentService,
    private readonly broker: Pick<SimulatedBrokerAdapter, 'getOrderBook' | 'cancelOrder' | 'getPositions'>,
  ) {}

  async isTradingHalted(userId: string, executionMode: ExecutionMode): Promise<{ halted: boolean; reason: string | null }> {
    const [row] = await this.db
      .select()
      .from(reconciliationState)
      .where(
        and(
          eq(reconciliationState.userId, userId),
          eq(reconciliationState.runType, executionMode),
        ),
      )
      .limit(1);

    if (!row || !Array.isArray(row.pendingCommands)) {
      return { halted: false, reason: null };
    }
    const marker = (row.pendingCommands as PersistedHaltMarker[]).find(
      (item) => item && item.type === 'TRADING_HALT' && item.active,
    );
    return marker ? { halted: true, reason: marker.reason } : { halted: false, reason: null };
  }

  private async persistHaltMarker(params: {
    userId: string;
    executionMode: ExecutionMode;
    active: boolean;
    reason: string;
    operatorId?: string;
  }): Promise<void> {
    const marker: PersistedHaltMarker = {
      type: 'TRADING_HALT',
      active: params.active,
      reason: params.reason,
      updatedAt: new Date().toISOString(),
      ...(params.operatorId ? { operatorId: params.operatorId } : {}),
    };

    const existing = await this.db
      .select()
      .from(reconciliationState)
      .where(
        and(
          eq(reconciliationState.userId, params.userId),
          eq(reconciliationState.runType, params.executionMode),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      await this.db
        .update(reconciliationState)
        .set({
          pendingCommands: params.active ? [marker] : [],
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(reconciliationState.userId, params.userId),
            eq(reconciliationState.runType, params.executionMode),
          ),
        );
    } else {
      await this.db.insert(reconciliationState).values({
        userId: params.userId,
        runType: params.executionMode,
        pendingCommands: params.active ? [marker] : [],
        lastProcessedBar: new Date(),
      });
    }
  }

  private async getLocalOpenPositions(
    userId: string,
    executionMode: ExecutionMode,
  ): Promise<Array<{ optionSymbol: string; side: string; quantity: number }>> {
    if (executionMode === 'live') {
      const rows = await this.db
        .select({
          optionSymbol: livePositions.optionSymbol,
          side: livePositions.side,
          quantity: livePositions.quantity,
        })
        .from(livePositions)
        .where(and(eq(livePositions.userId, userId), isNull(livePositions.closedAt)));
      return rows;
    }

    const [portfolio] = await this.db
      .select({ id: paperPortfolios.id })
      .from(paperPortfolios)
      .where(eq(paperPortfolios.userId, userId))
      .limit(1);
    if (!portfolio) return [];

    return this.db
      .select({
        optionSymbol: paperPositions.optionSymbol,
        side: paperPositions.side,
        quantity: paperPositions.quantity,
      })
      .from(paperPositions)
      .where(and(eq(paperPositions.portfolioId, portfolio.id), isNull(paperPositions.closedAt)));
  }

  /**
   * Continuous reconciliation pass:
   * 1. Syncs non-terminal order_intents with broker orderBook.
   * 2. Compares local open positions vs broker open positions.
   * 3. Triggers an explicit trading halt + audit log on critical discrepancies.
   */
  async reconcileIntentsAndPositions(params: {
    userId: string;
    tradingAccountId: string;
    executionMode: ExecutionMode;
    fencingEpoch: number;
    leaderLockKey?: string;
    maxQuarantinedBeforeHalt?: number;
  }): Promise<ReconciliationSummary> {
    const activeStates: OrderIntentState[] = [
      'SUBMITTING',
      'AMBIGUOUS',
      'QUARANTINED',
      'ACCEPTED',
      'PARTIAL_FILL',
      'CANCEL_REQUESTED',
    ];

    const openIntents = (await this.db
      .select()
      .from(orderIntents)
      .where(
        and(
          eq(orderIntents.userId, params.userId),
          eq(orderIntents.tradingAccountId, params.tradingAccountId),
          eq(orderIntents.executionMode, params.executionMode),
          inArray(orderIntents.state, activeStates),
        ),
      )) as OrderIntentRow[];

    const book = await this.broker.getOrderBook();
    let reconciledIntents = 0;
    let quarantinedIntents = 0;
    const discrepancies: PositionDiscrepancy[] = [];

    for (const intent of openIntents) {
      const match = book.find(
        (o) =>
          o.clientOrderId === intent.clientOrderId ||
          (intent.brokerOrderId && o.orderId === intent.brokerOrderId),
      );

      if (!match) {
        if (intent.state !== 'QUARANTINED') {
          await this.intentService.updateIntentWithFencing({
            intentId: intent.id,
            expectedStateVersion: intent.stateVersion,
            fencingEpoch: params.fencingEpoch,
            leaderLockKey: params.leaderLockKey,
            userId: params.userId,
            tradingAccountId: params.tradingAccountId,
            nextState: 'QUARANTINED',
            lastError: 'Intent absent from broker orderBook during reconciliation pass',
          });
        }
        quarantinedIntents++;
        discrepancies.push({
          kind: 'QUARANTINED_INTENT',
          optionSymbol: intent.optionSymbol,
          detail: `Order intent ${intent.clientOrderId} missing from broker orderBook`,
        });
        continue;
      }

      const mappedState: OrderIntentState =
        match.status === 'COMPLETE'
          ? 'FILLED'
          : match.status === 'REJECTED'
            ? 'REJECTED'
            : match.status === 'CANCELLED'
              ? 'CANCELLED'
              : match.filledQuantity > 0
                ? 'PARTIAL_FILL'
                : 'ACCEPTED';

      if (
        mappedState !== intent.state ||
        match.filledQuantity !== intent.filledQuantity ||
        match.orderId !== intent.brokerOrderId
      ) {
        await this.intentService.updateIntentWithFencing({
          intentId: intent.id,
          expectedStateVersion: intent.stateVersion,
          fencingEpoch: params.fencingEpoch,
          leaderLockKey: params.leaderLockKey,
          userId: params.userId,
          tradingAccountId: params.tradingAccountId,
          nextState: mappedState,
          brokerOrderId: match.orderId,
          filledQuantity: match.filledQuantity,
        });
        reconciledIntents++;
      }
    }

    const [localPositions, brokerPositions] = await Promise.all([
      this.getLocalOpenPositions(params.userId, params.executionMode),
      this.broker.getPositions(),
    ]);

    const localMap = new Map(localPositions.map((p) => [p.optionSymbol, p]));
    const brokerMap = new Map<string, SimulatedBrokerPosition>(
      brokerPositions.map((p) => [p.optionSymbol, p]),
    );

    for (const [symbol, bp] of brokerMap.entries()) {
      const lp = localMap.get(symbol);
      const normalizedLocalSide = lp?.side === 'LONG' ? 'BUY' : lp?.side === 'SHORT' ? 'SELL' : lp?.side;
      if (!lp) {
        discrepancies.push({
          kind: 'MISSING_LOCAL_POSITION',
          optionSymbol: symbol,
          brokerSide: bp.side,
          brokerQuantity: bp.quantity,
          detail: `Broker holds ${bp.side} ${bp.quantity} ${symbol}, missing in local DB`,
        });
      } else if (normalizedLocalSide !== bp.side) {
        discrepancies.push({
          kind: 'SIDE_MISMATCH',
          optionSymbol: symbol,
          localSide: lp.side,
          localQuantity: lp.quantity,
          brokerSide: bp.side,
          brokerQuantity: bp.quantity,
          detail: `Side mismatch on ${symbol}: local=${lp.side} vs broker=${bp.side}`,
        });
      } else if (lp.quantity !== bp.quantity) {
        discrepancies.push({
          kind: 'QUANTITY_MISMATCH',
          optionSymbol: symbol,
          localSide: lp.side,
          localQuantity: lp.quantity,
          brokerSide: bp.side,
          brokerQuantity: bp.quantity,
          detail: `Quantity mismatch on ${symbol}: local=${lp.quantity} vs broker=${bp.quantity}`,
        });
      }
    }

    for (const [symbol, lp] of localMap.entries()) {
      if (!brokerMap.has(symbol)) {
        discrepancies.push({
          kind: 'MISSING_BROKER_POSITION',
          optionSymbol: symbol,
          localSide: lp.side,
          localQuantity: lp.quantity,
          detail: `Local DB holds ${lp.side} ${lp.quantity} ${symbol}, absent at broker`,
        });
      }
    }

    const maxQ = params.maxQuarantinedBeforeHalt ?? 1;
    const positionMismatchCount = discrepancies.filter((d) => d.kind !== 'QUARANTINED_INTENT').length;
    const shouldHalt = positionMismatchCount > 0 || quarantinedIntents >= maxQ;

    let haltReason: string | null = null;
    if (shouldHalt) {
      haltReason = discrepancies.map((d) => d.detail).join('; ');
      await this.persistHaltMarker({
        userId: params.userId,
        executionMode: params.executionMode,
        active: true,
        reason: haltReason,
      });
      await this.db.insert(auditLogs).values({
        userId: params.userId,
        action: 'TRADING_HALTED_RECONCILIATION',
        entityType: 'reconciliation_state',
        newValues: {
          executionMode: params.executionMode,
          discrepancyCount: discrepancies.length,
          reason: haltReason,
        },
      });
    }

    return {
      reconciledIntents,
      quarantinedIntents,
      discrepancies,
      haltTriggered: shouldHalt,
      haltReason,
    };
  }

  async acknowledgeAndClearHalt(params: {
    userId: string;
    executionMode: ExecutionMode;
    operatorId: string;
    reason: string;
  }): Promise<void> {
    await this.persistHaltMarker({
      userId: params.userId,
      executionMode: params.executionMode,
      active: false,
      reason: params.reason,
      operatorId: params.operatorId,
    });
    await this.db.insert(auditLogs).values({
      userId: params.userId,
      action: 'TRADING_HALT_CLEARED',
      entityType: 'reconciliation_state',
      newValues: {
        executionMode: params.executionMode,
        operatorId: params.operatorId,
        reason: params.reason,
      },
    });
  }

  /**
   * Emergency Kill Switch:
   * 1. Cancels all open broker orders.
   * 2. Marks non-terminal order_intents as CANCELLED.
   * 3. Disables active strategies for the user.
   * 4. Persists trading halt and writes an immutable audit_logs entry.
   */
  async emergencyStop(params: {
    userId: string;
    tradingAccountId: string;
    executionMode: ExecutionMode;
    fencingEpoch: number;
    reason: string;
    leaderLockKey?: string;
  }): Promise<EmergencyStopResult> {
    const book = await this.broker.getOrderBook();
    let cancelledBrokerOrders = 0;
    let failedBrokerCancels = 0;
    const failedOrderIds = new Set<string>();
    for (const ord of book) {
      if (ord.status === 'OPEN' || ord.status === 'PARTIAL') {
        try {
          const ok = await this.broker.cancelOrder(ord.orderId);
          if (ok) {
            cancelledBrokerOrders++;
          } else {
            failedBrokerCancels++;
            failedOrderIds.add(ord.orderId);
          }
        } catch {
          failedBrokerCancels++;
          failedOrderIds.add(ord.orderId);
        }
      }
    }

    const cancellableStates: OrderIntentState[] = [
      'CREATED',
      'CLAIM_PENDING',
      'ACCEPTED',
      'PARTIAL_FILL',
      'CANCEL_REQUESTED',
    ];
    const openIntents = (await this.db
      .select()
      .from(orderIntents)
      .where(
        and(
          eq(orderIntents.userId, params.userId),
          eq(orderIntents.tradingAccountId, params.tradingAccountId),
          eq(orderIntents.executionMode, params.executionMode),
          inArray(orderIntents.state, cancellableStates),
        ),
      )) as OrderIntentRow[];

    let cancelledIntents = 0;
    let cancelRequestedIntents = 0;
    for (const intent of openIntents) {
      const cancelFailed = Boolean(intent.brokerOrderId && failedOrderIds.has(intent.brokerOrderId));
      const nextState: OrderIntentState = cancelFailed ? 'CANCEL_REQUESTED' : 'CANCELLED';
      if (intent.state !== nextState) {
        await this.intentService.updateIntentWithFencing({
          intentId: intent.id,
          expectedStateVersion: intent.stateVersion,
          fencingEpoch: params.fencingEpoch,
          leaderLockKey: params.leaderLockKey,
          userId: params.userId,
          tradingAccountId: params.tradingAccountId,
          nextState,
          lastError: `Emergency stop: ${params.reason}`,
        });
      }
      if (cancelFailed) {
        cancelRequestedIntents++;
      } else {
        cancelledIntents++;
      }
    }

    const openLocalPositions = await this.getLocalOpenPositions(params.userId, params.executionMode);

    const disabledRows = await this.db
      .update(strategies)
      .set({ isActive: false, updatedAt: new Date() })
      .where(and(eq(strategies.userId, params.userId), eq(strategies.isActive, true)))
      .returning({ id: strategies.id });

    await this.persistHaltMarker({
      userId: params.userId,
      executionMode: params.executionMode,
      active: true,
      reason: `EMERGENCY_STOP: ${params.reason}`,
    });

    await this.db.insert(auditLogs).values({
      userId: params.userId,
      action: 'EMERGENCY_STOP_EXECUTED',
      entityType: 'order_intents',
      newValues: {
        executionMode: params.executionMode,
        cancelledBrokerOrders,
        failedBrokerCancels,
        cancelledIntents,
        cancelRequestedIntents,
        openPositionsRemaining: openLocalPositions.length,
        disabledStrategies: disabledRows.length,
        reason: params.reason,
      },
    });

    return {
      cancelledBrokerOrders,
      failedBrokerCancels,
      cancelledIntents,
      cancelRequestedIntents,
      openPositionsRemaining: openLocalPositions.length,
      disabledStrategies: disabledRows.length,
      haltPersisted: true,
    };
  }
}
