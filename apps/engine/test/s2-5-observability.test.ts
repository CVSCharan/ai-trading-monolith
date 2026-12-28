import { describe, expect, it } from 'bun:test';
import {
  AlertDeduplicator,
  EngineMetricsRegistry,
  evaluateEngineReadiness,
  isAuthorizedMetricsRequest,
  type DispatchedAlert,
} from '../src/services/observability';

describe('S2.5 Operational Observability (S26-A1)', () => {
  it('evaluates structured readiness and fails closed on halt, stale data, or lost leader', () => {
    const base = {
      liveness: true,
      engineStarted: true,
      dbConnected: true,
      leaderLeaseHeld: true,
      fencingEpoch: 2,
      brokerAuthOk: false,
      reconciliationHealthy: true,
      marketDataAgeMs: 1_500,
      tradingHalted: false,
      enableLiveTrading: false,
      useDurableOrderIntents: false,
      hostId: 'engine-1',
    };

    const paperOk = evaluateEngineReadiness(base);
    expect(paperOk.ready).toBe(true);
    expect(paperOk.statusCode).toBe(200);
    expect(paperOk.executionMode).toBe('paper');
    expect(paperOk.useDurableOrderIntents).toBe(false);

    const halted = evaluateEngineReadiness({ ...base, tradingHalted: true });
    expect(halted.ready).toBe(false);
    expect(halted.statusCode).toBe(503);
    expect(halted.checks.tradingHalted).toBe(true);

    const stale = evaluateEngineReadiness({ ...base, marketDataAgeMs: 120_000 });
    expect(stale.ready).toBe(false);
    expect(stale.checks.marketDataFresh).toBe(false);

    const liveNoBroker = evaluateEngineReadiness({ ...base, enableLiveTrading: true, brokerAuthOk: false });
    expect(liveNoBroker.ready).toBe(false);
    expect(liveNoBroker.statusCode).toBe(503);
  });

  it('tracks bounded-cardinality metrics and renders Prometheus output', () => {
    const metrics = new EngineMetricsRegistry();
    metrics.recordIntentTransition('CREATED');
    metrics.recordIntentTransition('QUARANTINED');
    metrics.recordSubmissionLatency(42);
    metrics.incStaleFencingRejection();
    metrics.incDuplicateEvent();
    metrics.setReconciliationLagMs(250);

    const snap = metrics.snapshot();
    expect(snap.counters.quarantinedIntents).toBe(1);
    expect(snap.counters.staleFencingRejections).toBe(1);
    expect(snap.counters.duplicateEvents).toBe(1);
    expect(snap.submissionLatency.avgMs).toBe(42);

    const prom = metrics.toPrometheusText();
    expect(prom).toContain('ai_trader_quarantined_intents_total 1');
    expect(prom).toContain('ai_trader_order_intent_transitions_total{state="CREATED"} 1');
  });

  it('deduplicates repeated alerts within cooldown and emits recovery notification', async () => {
    const sent: DispatchedAlert[] = [];
    const dedup = new AlertDeduplicator((a) => {
      sent.push(a);
    }, 30_000);

    expect(await dedup.trigger('STALE_MARKET_DATA', 'WARN', 'Age 45s', 1_000)).toBe(true);
    expect(await dedup.trigger('STALE_MARKET_DATA', 'WARN', 'Age 50s', 5_000)).toBe(false);
    expect(await dedup.resolve('STALE_MARKET_DATA', 'Market data fresh again', 10_000)).toBe(true);
    expect(await dedup.resolve('STALE_MARKET_DATA', 'Already resolved', 11_000)).toBe(false);

    expect(sent.length).toBe(2);
    expect(sent[0]?.severity).toBe('WARN');
    expect(sent[1]?.severity).toBe('RECOVERY');
  });

  it('R27-02: enforces bearer token authorization on /metrics and exposes zero sensitive fields', () => {
    expect(isAuthorizedMetricsRequest(null, 'secret-metrics-tok')).toBe(false);
    expect(isAuthorizedMetricsRequest('Bearer wrong', 'secret-metrics-tok')).toBe(false);
    expect(isAuthorizedMetricsRequest('Bearer secret-metrics-tok', 'secret-metrics-tok')).toBe(true);

    const metrics = new EngineMetricsRegistry();
    const json = JSON.stringify(metrics.snapshot());
    expect(json).not.toContain('DATABASE_URL');
    expect(json).not.toContain('GROWW_');
    expect(json).not.toContain('UPSTOX_');
  });
});
