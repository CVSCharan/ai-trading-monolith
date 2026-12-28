import { describe, expect, it } from 'bun:test';
import {
  AlertDeduplicator,
  EngineMetricsRegistry,
  evaluateEngineReadiness,
  evaluateMetricsAccess,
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

    // Fail closed in production when ENGINE_METRICS_TOKEN is missing
    expect(evaluateMetricsAccess(null, undefined, 'production')).toEqual({
      authorized: false,
      status: 503,
      error: 'Metrics endpoint disabled: ENGINE_METRICS_TOKEN not set',
    });
    expect(evaluateMetricsAccess('Bearer wrong', 'tok-123', 'production').status).toBe(401);
    expect(evaluateMetricsAccess('Bearer tok-123', 'tok-123', 'production').authorized).toBe(true);
  });

  it('continues increasing marketDataAgeMs during a complete feed outage and redacts secrets in alerts', async () => {
    const metrics = new EngineMetricsRegistry();
    const t0 = 1_700_000_000_000;
    metrics.recordMarketTickTimestamp(t0);
    expect(metrics.snapshot(t0 + 2_000).gauges.marketDataAgeMs).toBe(2_000);
    expect(metrics.snapshot(t0 + 45_000).gauges.marketDataAgeMs).toBe(45_000);

    const sent: DispatchedAlert[] = [];
    const dedup = new AlertDeduplicator((a) => {
      sent.push(a);
    }, 10_000);
    await dedup.trigger(
      'DB_UNAVAILABLE',
      'CRITICAL',
      'Failed Bearer my-secret-jwt postgresql://user:pass@host/db GROWW_TOTP_SECRET=ABC123',
      t0,
    );
    expect(sent[0]?.message).toContain('Bearer [REDACTED]');
    expect(sent[0]?.message).toContain('postgresql://[REDACTED]');
    expect(sent[0]?.message).toContain('GROWW_TOTP_SECRET=[REDACTED]');
  });
});
