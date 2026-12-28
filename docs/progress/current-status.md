# AI Trader — Current Status & Context Retrieval

- **Project Purpose:** Automated Indian options trading platform (NIFTY/BANKNIFTY) with Paper-first execution (`apps/engine`), Elysia API (`apps/api`), React frontend (`apps/web`), and shared strategy/domain packages (`packages/shared`, `packages/strategy-core`).
- **Release Baseline:** `main` @ `009d82a24c3467b40bf3b2c8d65432d53602daf0` (Sprint 24 PR #35/#36, Sprint 25 PR #37/#38, Sprint 26 PR #39 merged).
- **Active Sprint & Branch:** Sprint 27 on `feat/sprint-27-operational-qualification` (Tasks `S27-A1..S27-F1`, held at infrastructure & paper deployment authorization gate).
- **Authoritative Specifications:** [Phase S2 Trading Integrity Specs](../architecture/phase-s2-trading-integrity-specs.md), [Disaster Recovery](../architecture/disaster-recovery.md), [VPS Runbook](../deployment/vps-runbook.md), [Sprint 27 Plan](./sprints/sprint-27.md).
- **Mandatory Safety Restrictions:** `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false` in prod; no real broker orders, no prod DB migrations, no prod deployment, no paid infra changes.
- **Open Blockers:** `R27-07` (Render API suspended / Cloudflare challenged; Option B Oracle VPS co-location recommended), `R27-08` (5-session paper observation `0/5`, pending deployment approval).
- **Next Authorized Actions:** Review & merge Sprint 27 PR, approve Option B VPS deployment (`ENABLE_LIVE_TRADING=false`), and begin 5-session paper/shadow validation.
