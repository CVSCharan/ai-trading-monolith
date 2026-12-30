# AI Trader — Technical Context Entry Point

> **Purpose:** Concise context recovery entry point. Link to authoritative domain docs rather than duplicating them.

---

## 1. Product Objectives & Non-Goals
- **Objective:** Automated Indian options & equity algorithmic trading platform (NSE/BSE/MCX) with Paper-first deterministic execution, backtesting, AI-assisted Market Pulse & Trade Auditor, and multi-broker support (Groww, Upstox).
- **Non-Goals (Current Phase):** Real-money live execution (`NO-GO`), multi-region HA clustering, or paid infrastructure (`₹0/month` target).

## 2. Technology Stack & Workspace Structure
- **Runtime / Package Manager:** Bun `1.3+`, Turborepo monorepo (`TypeScript` strict mode).
- **Workspaces:**
  - `apps/web` — React 18 + Vite SPA + Tailwind + Lightweight Charts (deployed on Vercel Hobby).
  - `apps/api` — Elysia HTTP + WebSocket API (`/api/market/ws`), Better Auth (Passkeys/2FA/Sessions), News & Backtest workers, Engine Watchdog.
  - `apps/engine` — Standalone execution engine (`0x41495452` advisory leader lock, live/paper tick & bar aggregation, `15:00 IST` square-off).
  - `packages/shared` — Timezone helpers (`Asia/Kolkata`), market session clocks, discipline guardrails, broker clients.
  - `packages/strategy-core` — Zero-dependency deterministic EMA/strategy engine.
  - `packages/mcp-server` — MCP integration tools.

## 3. Architecture, Database & Deployment Topology
- **Topology:** `Vercel (https://ai-trader.charan-cvs.dev)` → `Caddy 2.8 HTTPS Proxy` → `Oracle Hyderabad VPS (ap-hyderabad-1, 129.225.122.202)` running `ai-trader-api` (`:3000` private) + `ai-trader-engine` (`127.0.0.1:3001` loopback only) → `Neon PostgreSQL 18 (aws-ap-southeast-1 Singapore, aged-lab-59772570)`.
- **Cold Recovery DB:** `square-term-39311899` (`aws-us-east-2` Ohio) retained read-only as cold recovery snapshot.
- **Render:** `https://ai-trader-api-jpl9.onrender.com` suspended (`HTTP 503`, free allowance exhausted); retained in config, **UNAVAILABLE** for rollback.
- **Cost Constraint:** **`₹0/month`** (Oracle Always Free, Neon Free `10/10` projects, Vercel Hobby, GitHub).

## 4. Safety Invariants & Security
- `ENABLE_LIVE_TRADING=false` and `USE_DURABLE_ORDER_INTENTS=false` on both API and Engine.
- Fail-closed CORS & Better Auth `trustedOrigins` (`https://ai-trader.charan-cvs.dev` + team previews), `HttpOnly; Secure; SameSite=None` cookies with Origin/CSRF enforcement, Caddy external `403` on `/metrics` & `/ready`.
- ECC verification methodology from `CVSCharan/ECC` applied across security, integration, and release gates.

## 5. Canonical Documentation Map
- **Current State:** [PROJECT_STATUS.md](./PROJECT_STATUS.md)
- **Active Sprint & Risks:** [planning/current-sprint.md](./planning/current-sprint.md) · [planning/risk-register.md](./planning/risk-register.md)
- **Roadmap & Backlog:** [ROADMAP.md](./ROADMAP.md) · [BACKLOG.md](./BACKLOG.md)
- **Architecture & ADRs:** [architecture/architecture.md](./architecture/architecture.md) · [architecture/adr-neon-region-co-location.md](./architecture/adr-neon-region-co-location.md)
- **Operations & Releases:** [deployment/release-history.md](./deployment/release-history.md) · [deployment/environment-matrix.md](./deployment/environment-matrix.md) · [deployment/vps-runbook.md](./deployment/vps-runbook.md) · [deployment/neon-singapore-migration-runbook.md](./deployment/neon-singapore-migration-runbook.md)
- **Session Handoff & Log:** [context/latest-handoff.md](./context/latest-handoff.md) · [context/execution-log.md](./context/execution-log.md)
