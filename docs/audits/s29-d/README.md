# S29-D — 60-Minute Runtime Qualification Evidence

> **Status:** `CONDITIONAL PASS` (Paper-trading workload only; `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false`)
> **Window (UTC):** `2026-12-29T03:05:56.379674+00:00` → `2026-12-29T04:05:02.692035+00:00`
> **Actual Elapsed Duration:** `3546.3s` (**60/60** samples at 60s intervals — distinguished from a strict uninterrupted 3600s window)

## Artifacts in This Directory
- [s29d_soak.py](file:///Volumes/CVS%20Sandisk%201TB%20SkyBlue/AI%20Trading/groww-ai-trading-monolith/docs/audits/s29-d/s29d_soak.py) — Continuous soak sampler script
- [s29d_soak.jsonl](file:///Volumes/CVS%20Sandisk%201TB%20SkyBlue/AI%20Trading/groww-ai-trading-monolith/docs/audits/s29-d/s29d_soak.jsonl) — Sanitized 60-sample raw telemetry log (no secrets)

## Observed Soak Metrics

| Metric | Threshold | Observed | Status |
|---|---|---|---|
| Persistent HTTPS `/health` | `200`, `< 0.1%` 5xx | **60/60** `200`, **0** `5xx` | PASS |
| Persistent HTTPS `/health` Latency | `p95 < 500 ms` | `min 276.2` · `p50 309.0` · **`p95 404.9`** · `p99/max 574.7 ms` | PASS |
| Unauthenticated `/api/trades/recent` | `401` | **60/60** `401` | PASS |
| Host Available RAM (`952 MiB` total) | `>= 20%` sustained | `min 263 MiB` (**27.6%**) · `avg 412.4 MiB` (**43.3%**) · `max 435 MiB` (**45.7%**) | PASS |
| Swap Usage / Paging (`vmstat`) | Stable | `185–198 MiB` used; `si_max=4`, `so_max=3340` (single spike at sample 2, `0` on samples 3–60) | PASS |
| Host CPU Busy (`vmstat`) | `< 70%` sustained | `avg 4.2%` (single `82.0%` spike at sample 2, `1–16%` otherwise) | PASS |
| Root Disk Usage | Healthy | `max 22%` | PASS |
| Container Restarts / OOM Kills | `0` / `false` | `api`: `0`/`false` · `caddy`: `0`/`false` · `engine`: `0`/`false` | PASS |
| Container Memory Range | Within limits | `api` `70.99–124.1 MiB` (`/ 384 MiB`) · `caddy` `15.77–32.16 MiB` (`/ 96 MiB`) · `engine` `37.77–59.06 MiB` | PASS |
| Engine `/ready` & Leader Lock | `ready:true`, `leader:true` | **60/60** `ready=True`, **60/60** `leader=True` | PASS |

## Authenticated API Latency (Follow-up Investigation Scheduled for Sprint 30)
- `GET /api/auth/get-session`: `2322.4 ms`
- `GET /api/market/sessions`: `1413.1 ms`
- `GET /api/strategies`: `1834.7 ms`
- `GET /api/trades/recent`: `2077.3 ms`
