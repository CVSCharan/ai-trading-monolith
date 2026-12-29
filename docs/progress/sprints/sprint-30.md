# Sprint 30 — Database & Authenticated API Performance Optimization (Planned)

> **Status:** `PLANNED` (Triggered by S29-D authenticated endpoint latency observation: 1.4s–2.3s on DB-backed routes vs 404.9ms p95 on `/health`).
> **Constraint:** Do NOT introduce Redis, Kubernetes, additional VPS instances, or paid infrastructure without benchmark evidence proving existing capacity/architecture requires it.

## Backlog & Acceptance Criteria

| Task ID | Scope | Acceptance Criteria | Status |
|---|---|---|---|
| **S30-01** | Neon Region & Connection Pooling Assessment | Measured: Neon `us-east-2` (`ep-odd-sunset-bd6bh243-pooler.c-8.us-east-2.aws.neon.tech`), `DATABASE_POOL_SIZE=10`, VPS→Neon TCP RTT **`219.3–237.7 ms`** (~235 ms/round-trip), explaining `/health` `235.2 ms` local Caddy latency | `DONE` |
| **S30-02** | API Request Timing Instrumentation | Measured from VPS (5 warm samples): `/api/auth/get-session` `2342.7–2353.0 ms` (~10 RTTs), `/api/market/sessions` `1406.8–1413.5 ms` (~6 RTTs), `/api/strategies` `1809.1–1877.4 ms` (~8 RTTs), `/api/trades/recent` `1808.1–1851.8 ms` (~8 RTTs) | `DONE` |
| **S30-03** | Auth Middleware Profiling | Identified in `auth-middleware.ts`: global `authPlugin` runs `auth.api.getSession` on `/api/auth/*` (doubling `/api/auth/get-session`) and runs an extra sequential `userProfiles` `SELECT` on every request | `IN_PROGRESS` |
| **S30-04** | Database Query & Index Analysis | Run `EXPLAIN (ANALYZE, BUFFERS)` on top slow queries; add missing composite indexes where sequential scans occur | `TODO` |
| **S30-05** | N+1 Query Elimination | Audit `strategies`, `trades`, and `sessions` routes for N+1 queries and consolidate into batched/joined queries | `TODO` |
| **S30-06** | Safe Caching Where Justified | Add short-TTL in-process caching only for non-sensitive read-heavy reference data (e.g., market session schedules) with explicit invalidation | `TODO` |
| **S30-07** | Controlled Concurrency & Capacity Benchmark | Run before-and-after k6/autocannon/Python concurrency benchmarks from VPS & external client; target authenticated `p95 < 500 ms` without >70% CPU or <20% RAM headroom | `TODO` |
