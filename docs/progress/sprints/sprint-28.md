# Sprint 28 — Infrastructure Recovery & Operational Qualification

> **Branch:** `feat/sprint-28-infra-qualification` → **PR #41** (unmerged; held at infrastructure & paper deployment authorization gate)
> **Baseline `main`:** `8575aea45e8f8f6f734e93f686cef313d815347f` (Sprint 27 PR #40 merged)
> **Safety Restrictions:** `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false` in prod; NO production deployment, NO DNS changes, NO prod DB mutations, NO paid infra changes, NO live broker orders.

## Workstreams & Task Register

| Task ID | Workstream | Priority | Owner Role | Objective | Status |
|---|---|---|---|---|---|
| **S28-A1** | Architecture & Capacity | P0 | SRE / Systems Architect | Read-only VPS audit (`952 MiB` RAM / `467 MiB` free, `58.2 MiB` engine RSS, `si=0/so=0`, `0` OOMs) + local API RSS/latency benchmark (`132.6–134.9 MiB`, `p95=1.28ms`) | `DONE` |
| **S28-B1** | Security & Perimeter | P0 | DevSecOps / Security | Audit `rpcbind:111` (blocked by `iptables` rule 5 `REJECT`), identify pre-cutover `iptables` + OCI Security List requirement for Caddy `80/443`, verify `ai-trader-api.charan-cvs.dev` DNS unset | `DONE` |
| **S28-C1** | Engine Safety & Observability | P0/P1 | Backend / Trading Eng | Fail-closed `/metrics` in `NODE_ENV=production` (`evaluateMetricsAccess` 503/401), dynamic `marketDataAgeMs` during feed outages, `sanitizeAlertMessage` secret redaction | `CI_VERIFIED` (pending PR #41) |
| **S28-D1** | API & DB Integrity | P0 | PostgreSQL / Backend | Verify `0000_kind_natasha_romanoff.sql` + 36/36 Postgres integration tests + `ENABLE_LIVE_TRADING=false` / `USE_DURABLE_ORDER_INTENTS=false` | `CI_VERIFIED` (pending PR #41) |
| **S28-E1** | QA & Regression | P0 | QA Lead | Full `typecheck`, `lint`, `build`, `test:unit`, and `REQUIRE_INTEGRATION_DB=true` Postgres integration matrix | `CI_VERIFIED` (pending PR #41) |
| **S28-F1** | Docs & Release Evidence | P1 | Release Manager | Update `docs/README.md`, `current-status.md`, `sprint-28.md`, GitHub milestone/issues, and deliver Sprint 28 report | `IN_PROGRESS` |

## Capacity & Qualification Thresholds (Pre-Cutover)
- **Sustained Memory Headroom:** Total RSS <= `700 MiB` on `952 MiB` host (or upgrade to `>= 2–4 GiB` RAM VPS if RSS exceeds `750 MiB` / swap `si/so > 0` under load).
- **OOM Events:** `0` OOM kills in `dmesg` / `docker inspect`.
- **API Latency:** `/health` `p95 < 50 ms` locally/LAN.
- **Market Data Age:** Dynamically increments during feed outage; alert triggers if `marketDataAgeMs > 30,000 ms`.
