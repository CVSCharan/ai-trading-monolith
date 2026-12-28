# AI Trader — Current Status & Context Retrieval

- **Project Purpose:** Automated Indian options trading platform (NIFTY/BANKNIFTY) with Paper-first execution (`apps/engine`), Elysia API (`apps/api`), React frontend (`apps/web`), and shared strategy/domain packages (`packages/shared`, `packages/strategy-core`).
- **Release Baseline:** `main` @ `edc8bc8d463a4d2a5007789517c2bf754d9d0e60` (Sprint 24 PR #35/#36 + Sprint 25 PR #37/#38 merged; Main CI `52250824829`, GHCR `52250824871`).
- **Active Sprint & Branch:** Sprint 26 on `feat/sprint-26-reliability-and-contracts` (Tasks `S26-A1`, `S26-B1`, `S26-C1`, `S26-D1`, `S26-E1`, `S26-F1`).
- **Authoritative Specifications:** [Phase S2 Trading Integrity Specs](../architecture/phase-s2-trading-integrity-specs.md), [Disaster Recovery](../architecture/disaster-recovery.md), [VPS Runbook](../deployment/vps-runbook.md), [Sprint 26 Plan](./sprints/sprint-26.md).
- **Mandatory Safety Restrictions:** `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false` in prod; no real broker orders, no prod DB migrations, no prod deployment, no paid infra changes.
- **Open Blockers:** `R26-01` (VPS running older `1d8d547`), `R26-02` (Render API suspended / Cloudflare challenged).
- **Last Verified Evidence:** `208` unit/component + `31/31` Postgres integration (128 assertions) + `14/14` Authenticated E2E on `edc8bc8`.
- **Next Authorized Actions:** Execute Sprint 26 (`S26-A`..`S26-F`) in isolated dev/test environments and stop at Sprint 26 protected release review gate.
