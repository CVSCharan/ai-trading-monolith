# AI Trader — Current Status & Context Retrieval

- **Project Purpose:** Automated Indian options trading platform (NIFTY/BANKNIFTY) with Paper-first execution (`apps/engine`), Elysia API (`apps/api`), React frontend (`apps/web`), and shared strategy/domain packages (`packages/shared`, `packages/strategy-core`).
- **Release Baseline:** `main` @ `8575aea45e8f8f6f734e93f686cef313d815347f` (Sprint 27 PR #40 merged; Main CI `52273776622`, GHCR `52273776747`).
- **Active Sprint & Branch:** Sprint 28 on `feat/sprint-28-infra-qualification` (**PR #41**, held at infrastructure & paper deployment authorization gate).
- **Authoritative Specifications:** [Phase S2 Trading Integrity Specs](../architecture/phase-s2-trading-integrity-specs.md), [Disaster Recovery](../architecture/disaster-recovery.md), [VPS Runbook](../deployment/vps-runbook.md), [Sprint 28 Plan](./sprints/sprint-28.md).
- **Mandatory Safety Restrictions:** `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false` in prod; no real broker orders, no prod DB migrations, no prod deployment, no DNS changes, no paid infra changes.
- **Open Blockers:** Option B VPS (`952 MiB` RAM) requires owner approval for controlled paper-only cutover (or upgrade to 2–4 GB RAM VPS); DNS `ai-trader-api.charan-cvs.dev` not yet pointed; 5-session paper observation `0/5` locked.
- **Next Authorized Actions:** Review & merge PR #41, approve Option B paper-only cutover (with `iptables`/OCI `80/443` ingress + pinned digests + `ENABLE_LIVE_TRADING=false`), then begin 5-session paper/shadow observation.
