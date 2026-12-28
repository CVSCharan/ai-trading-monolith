import type { OrderIntentState } from './order-intent-service';

export type AlertType =
  | 'UNEXPECTED_LIVE_CONFIG'
  | 'LOST_LEADER_OWNERSHIP'
  | 'RECONCILIATION_FAILURE'
  | 'QUARANTINED_ORDER_GROWTH'
  | 'STALE_MARKET_DATA'
  | 'DB_UNAVAILABLE'
  | 'BROKER_AUTH_FAILURE'
  | 'EMERGENCY_STOP_ACTIVATED'
  | 'DEPLOYMENT_REVISION_MISMATCH';

export interface ReadinessSignals {
  liveness: boolean;
  engineStarted: boolean;
  dbConnected: boolean;
  leaderLeaseHeld: boolean;
  fencingEpoch: number;
  brokerAuthOk: boolean;
  reconciliationHealthy: boolean;
  marketDataAgeMs: number | null;
  maxMarketDataStaleMs?: number;
  tradingHalted: boolean;
  enableLiveTrading: boolean;
  useDurableOrderIntents: boolean;
  hostId: string;
}

export interface ReadinessReport {
  ready: boolean;
  statusCode: 200 | 503;
  hostId: string;
  executionMode: 'live' | 'paper';
  useDurableOrderIntents: boolean;
  checks: {
    liveness: boolean;
    engineStarted: boolean;
    dbConnected: boolean;
    leaderLeaseHeld: boolean;
    fencingEpochValid: boolean;
    brokerAuthOk: boolean;
    reconciliationHealthy: boolean;
    marketDataFresh: boolean;
    tradingHalted: boolean;
  };
  timestamp: string;
}

/**
 * Evaluates structured engine readiness without leaking sensitive credentials or internal URLs.
 */
export function evaluateEngineReadiness(signals: ReadinessSignals): ReadinessReport {
  const maxStale = signals.maxMarketDataStaleMs ?? 30_000;
  const fencingEpochValid = Number.isInteger(signals.fencingEpoch) && signals.fencingEpoch >= 1;
  const marketDataFresh =
    signals.marketDataAgeMs === null ? true : signals.marketDataAgeMs >= 0 && signals.marketDataAgeMs <= maxStale;

  const brokerRequiredOk = signals.enableLiveTrading ? signals.brokerAuthOk : true;

  const ready =
    signals.liveness &&
    signals.engineStarted &&
    signals.dbConnected &&
    signals.leaderLeaseHeld &&
    fencingEpochValid &&
    brokerRequiredOk &&
    signals.reconciliationHealthy &&
    marketDataFresh &&
    !signals.tradingHalted;

  return {
    ready,
    statusCode: ready ? 200 : 503,
    hostId: signals.hostId,
    executionMode: signals.enableLiveTrading ? 'live' : 'paper',
    useDurableOrderIntents: signals.useDurableOrderIntents,
    checks: {
      liveness: signals.liveness,
      engineStarted: signals.engineStarted,
      dbConnected: signals.dbConnected,
      leaderLeaseHeld: signals.leaderLeaseHeld,
      fencingEpochValid,
      brokerAuthOk: signals.brokerAuthOk,
      reconciliationHealthy: signals.reconciliationHealthy,
      marketDataFresh,
      tradingHalted: signals.tradingHalted,
    },
    timestamp: new Date().toISOString(),
  };
}

/**
 * Bounded-cardinality metrics registry for trading engine & execution integrity.
 */
export class EngineMetricsRegistry {
  private readonly intentTransitions = new Map<OrderIntentState, number>();
  private submissionCount = 0;
  private submissionLatencySumMs = 0;
  private submissionLatencyMaxMs = 0;
  private brokerTimeouts = 0;
  private brokerErrors = 0;
  private quarantinedIntents = 0;
  private reconciliationLagMs = 0;
  private unexpectedFills = 0;
  private duplicateEvents = 0;
  private staleFencingRejections = 0;
  private marketDataAgeMs = 0;
  private emergencyStopEvents = 0;
  private dbTransactionFailures = 0;
  private schedulerHealthy = 1;
  private workerHealthy = 1;

  recordIntentTransition(state: OrderIntentState): void {
    this.intentTransitions.set(state, (this.intentTransitions.get(state) ?? 0) + 1);
    if (state === 'QUARANTINED') {
      this.quarantinedIntents++;
    }
  }

  recordSubmissionLatency(latencyMs: number): void {
    if (!Number.isFinite(latencyMs) || latencyMs < 0) return;
    this.submissionCount++;
    this.submissionLatencySumMs += latencyMs;
    if (latencyMs > this.submissionLatencyMaxMs) {
      this.submissionLatencyMaxMs = latencyMs;
    }
  }

  incBrokerTimeout(): void {
    this.brokerTimeouts++;
  }
  incBrokerError(): void {
    this.brokerErrors++;
  }
  incUnexpectedFill(): void {
    this.unexpectedFills++;
  }
  incDuplicateEvent(): void {
    this.duplicateEvents++;
  }
  incStaleFencingRejection(): void {
    this.staleFencingRejections++;
  }
  incEmergencyStop(): void {
    this.emergencyStopEvents++;
  }
  incDbTransactionFailure(): void {
    this.dbTransactionFailures++;
  }

  setReconciliationLagMs(lagMs: number): void {
    this.reconciliationLagMs = Math.max(0, lagMs);
  }
  setMarketDataAgeMs(ageMs: number): void {
    this.marketDataAgeMs = Math.max(0, ageMs);
  }
  setWorkerHealth(schedulerHealthy: boolean, workerHealthy: boolean): void {
    this.schedulerHealthy = schedulerHealthy ? 1 : 0;
    this.workerHealthy = workerHealthy ? 1 : 0;
  }

  snapshot() {
    return {
      orderIntentTransitions: Object.fromEntries(this.intentTransitions.entries()),
      submissionLatency: {
        count: this.submissionCount,
        avgMs: this.submissionCount > 0 ? Number((this.submissionLatencySumMs / this.submissionCount).toFixed(2)) : 0,
        maxMs: Number(this.submissionLatencyMaxMs.toFixed(2)),
      },
      counters: {
        brokerTimeouts: this.brokerTimeouts,
        brokerErrors: this.brokerErrors,
        quarantinedIntents: this.quarantinedIntents,
        unexpectedFills: this.unexpectedFills,
        duplicateEvents: this.duplicateEvents,
        staleFencingRejections: this.staleFencingRejections,
        emergencyStopEvents: this.emergencyStopEvents,
        dbTransactionFailures: this.dbTransactionFailures,
      },
      gauges: {
        reconciliationLagMs: this.reconciliationLagMs,
        marketDataAgeMs: this.marketDataAgeMs,
        schedulerHealthy: this.schedulerHealthy,
        workerHealthy: this.workerHealthy,
      },
    };
  }

  toPrometheusText(): string {
    const lines: string[] = [
      `ai_trader_broker_timeouts_total ${this.brokerTimeouts}`,
      `ai_trader_broker_errors_total ${this.brokerErrors}`,
      `ai_trader_quarantined_intents_total ${this.quarantinedIntents}`,
      `ai_trader_unexpected_fills_total ${this.unexpectedFills}`,
      `ai_trader_duplicate_events_total ${this.duplicateEvents}`,
      `ai_trader_stale_fencing_rejections_total ${this.staleFencingRejections}`,
      `ai_trader_emergency_stop_events_total ${this.emergencyStopEvents}`,
      `ai_trader_db_tx_failures_total ${this.dbTransactionFailures}`,
      `ai_trader_reconciliation_lag_ms ${this.reconciliationLagMs}`,
      `ai_trader_market_data_age_ms ${this.marketDataAgeMs}`,
      `ai_trader_scheduler_healthy ${this.schedulerHealthy}`,
      `ai_trader_worker_healthy ${this.workerHealthy}`,
    ];
    for (const [state, count] of this.intentTransitions.entries()) {
      lines.push(`ai_trader_order_intent_transitions_total{state="${state}"} ${count}`);
    }
    return lines.join('\n') + '\n';
  }
}

export interface DispatchedAlert {
  type: AlertType;
  severity: 'WARN' | 'CRITICAL' | 'RECOVERY';
  message: string;
  timestamp: string;
}

export function isAuthorizedMetricsRequest(
  authHeader: string | null | undefined,
  expectedToken: string | undefined,
): boolean {
  if (!expectedToken || expectedToken.trim().length === 0) {
    return false;
  }
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const provided = authHeader.slice('Bearer '.length).trim();
  return provided.length > 0 && provided === expectedToken.trim();
}

/**
 * Rate-limited & deduplicated alert dispatcher with recovery notifications.
 */
export class AlertDeduplicator {
  private readonly lastSent = new Map<AlertType, number>();
  private readonly activeAlerts = new Set<AlertType>();

  constructor(
    private readonly sink: (alert: DispatchedAlert) => Promise<void> | void,
    private readonly dedupWindowMs = 60_000,
  ) {}

  async trigger(type: AlertType, severity: 'WARN' | 'CRITICAL', message: string, now = Date.now()): Promise<boolean> {
    const prev = this.lastSent.get(type);
    if (prev !== undefined && now - prev < this.dedupWindowMs) {
      return false;
    }
    this.lastSent.set(type, now);
    this.activeAlerts.add(type);
    await this.sink({ type, severity, message, timestamp: new Date(now).toISOString() });
    return true;
  }

  async resolve(type: AlertType, message: string, now = Date.now()): Promise<boolean> {
    if (!this.activeAlerts.has(type)) {
      return false;
    }
    this.activeAlerts.delete(type);
    this.lastSent.delete(type);
    await this.sink({ type, severity: 'RECOVERY', message, timestamp: new Date(now).toISOString() });
    return true;
  }
}
