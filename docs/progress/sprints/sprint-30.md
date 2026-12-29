# Sprint 30 — Database & Authenticated API Performance Optimization (Planned)

> **Status:** `PLANNED` (Triggered by S29-D authenticated endpoint latency observation: 1.4s–2.3s on DB-backed routes vs 404.9ms p95 on `/health`).
> **Constraint:** Do NOT introduce Redis, Kubernetes, additional VPS instances, or paid infrastructure without benchmark evidence proving existing capacity/architecture requires it.

## Backlog & Acceptance Criteria

| Task ID | Scope | Acceptance Criteria | Status |
|---|---|---|---|
| **S30-01** | Neon Region & Connection Pooling Assessment | Verify Neon project region vs Oracle VPS (`us-phoenix-1` / Oregon) RTT, pooler mode (`pgbouncer` vs direct), `DATABASE_POOL_SIZE`, and TCP/TLS handshake overhead | `TODO` |
| **S30-02** | API Request Timing Instrumentation | Add non-invasive Server-Timing / structured latency breakdown (auth middleware vs DB query vs serialization) on `/api/auth/session`, `/api/market/sessions`, `/api/strategies`, `/api/trades/recent` | `TODO` |
| **S30-03** | Auth Middleware Profiling | Measure `auth.api.getSession` DB round-trips per request and eliminate redundant session lookups across middleware + route handlers | `TODO` |
| **S30-04** | Database Query & Index Analysis | Run `EXPLAIN (ANALYZE, BUFFERS)` on top slow queries; add missing composite indexes where sequential scans occur | `TODO` |
| **S30-05** | N+1 Query Elimination | Audit `strategies`, `trades`, and `sessions` routes for N+1 queries and consolidate into batched/joined queries | `TODO` |
| **S30-06** | Safe Caching Where Justified | Add short-TTL in-process caching only for non-sensitive read-heavy reference data (e.g., market session schedules) with explicit invalidation | `TODO` |
| **S30-07** | Controlled Concurrency & Capacity Benchmark | Run before-and-after k6/autocannon/Python concurrency benchmarks from VPS & external client; target authenticated `p95 < 500 ms` without >70% CPU or <20% RAM headroom | `TODO` |
