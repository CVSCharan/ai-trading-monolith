# Sprint 27 — Operational Qualification & Infrastructure Recovery Plan

> **Branch:** `feat/sprint-27-operational-qualification` (held at infrastructure & paper deployment authorization gate)
> **Baseline `main`:** `009d82a24c3467b40bf3b2c8d65432d53602daf0` (Sprint 26 PR #39 merged)
> **Safety Restrictions:** `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false` in prod; NO live trading, NO prod DB migrations, NO unauthorized deployments, NO paid infra changes.

## Workstreams & Task Register

| Task ID | Workstream | Objective | Status |
|---|---|---|---|
| **S27-A1** | S27-A | Sprint 26 protected merge of PR #39 (`0203698` → `009d82a`) + post-merge CI verification | `DONE` |
| **S27-B1** | S27-B | Read-only Oracle VPS capacity audit (`x86_64`, 2 vCPU, 952 MiB RAM / 467 MiB free, 4 GiB swap, 45 GB disk / 36 GB free, engine 58.2 MiB) & Render (`srv-dcklnaq9lscs73auceqg`) investigation | `DONE` |
| **S27-C1** | S27-C | Resolve `R27-01`..`R27-06` (`/metrics` bearer auth + instrumentation, expanded Groww/Upstox contracts, expanded `PaperShadowHarness` outage/kill-switch tests) | `CI_VERIFIED` (pending PR) |
| **S27-D1** | S27-D | Prepare Option B local VPS deployment artifacts (`deploy/vps/docker-compose.yml`, `deploy/vps/Caddyfile`) without deploying | `DONE` (local) |
| **S27-E1** | S27-E | 5-trading-session Paper/Shadow Validation protocol & tracker (`0/5` sessions — locked pending deployment approval) | `LOCKED` |
| **S27-F1** | S27-F | Consolidated Sprint 27 ECC audit, verification matrix, and release review report | `IN_PROGRESS` |

## Five-Trading-Session Paper/Shadow Observation Tracker (`0/5`)
- [ ] **Session 1:** Baseline execution and ledger consistency
- [ ] **Session 2:** Full-session reconciliation and market data freshness
- [ ] **Session 3:** Restart, recovery, and replay verification
- [ ] **Session 4:** Operational stability and resource monitoring
- [ ] **Session 5:** Final reconciliation and acceptance report
