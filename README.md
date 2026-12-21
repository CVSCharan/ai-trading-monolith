# AI Trader — Quantitative Options & Multi-Broker Algorithmic Terminal

A high-performance algorithmic trading platform for Indian markets (NSE, BSE, MCX) supporting **Groww** and **Upstox** (API v3 & Analytics), featuring quantitative 9/21 EMA strategies, paper bot execution, durable PostgreSQL audit trails, and strict risk guardrails.

## Monorepo Structure (Bun Workspaces & Turborepo)

```
ai-trading-monolith/
├── apps/
│   ├── api/           # Elysia backend + Better Auth (Vercel Functions / Node)
│   ├── web/           # React + Vite + Tailwind CSS frontend (Vercel Static)
│   └── engine/        # Long-lived trading engine & WebSocket feeds (VPS / Docker)
├── packages/
│   ├── strategy-core/ # Pure quantitative strategy & backtest engine (zero deps)
│   └── shared/        # Multi-broker adapters, types, constants, timezone & session clocks
├── docs/              # Master documentation, sprint plans & regulatory guides
├── turbo.json         # Turborepo task orchestrator
├── package.json       # Root workspace config
├── tsconfig.json      # Base TypeScript configuration
└── CLAUDE.md          # Architectural rules & safety invariants
```

## Documentation

- [Algo Trading Guide](docs/guides/algo-trading-guide.md) — Comprehensive backtest to live bot guide
- [Production Deployment & Pre-Live Checklist](docs/deployment/production-checklist.md) — Pre-live gates & NSE regulatory checklist
- [Static-IP VPS Deployment Runbook](docs/deployment/vps-runbook.md) — 9-phase VPS provisioning, firewall, Neon & Docker rollout runbook
- [VPS Multi-App, Caddy & Ops Monitoring Guide](docs/deployment/vps-multi-app-architecture.md) — Excloud/Hostinger sizing, Docker + Caddy, Dockge/Beszel disk alerts & OpenBot isolation
- [Vercel Deployment & Hybrid Topology Guide](docs/deployment/vercel-deployment.md) — Edge UI deployment, static-IP engine separation & CORS/cookie runbook
- [Architectural Decision Records](docs/architecture/decisions.md) — Authoritative ADRs (Monorepo, Static-IP split, Dual-broker routing, Audit triggers, Strategy Verification)
- [System Architecture](docs/architecture/architecture.md) — Monorepo services, data flow, static-IP execution engine, and database models
- [Complete Platform & Sidecar Flow](docs/architecture/complete-platform-flow.md) — End-to-end daily workflow, sidecar usage matrix, and flow audit
- [Strategy Specification](docs/planning/strategy-docs-v2.md) — 9/21 EMA crossover options strategy specification & verification checklist
- [Strategy Handbook & Academy](apps/web/src/pages/TradingAcademyPage.tsx) — In-app interactive learning handbook, Greeks models, and live trade cross-verification (`/academy`, `/trade-auditor`)
- [Project Plan](docs/planning/project-plan.md) — Multi-sprint roadmap and deliverables
- [Sprint 20 Rollout & AI Agents](docs/progress/sprints/sprint-20.md) — Hybrid ₹0 rollout, auth hardening, UX triage & AI agents foundation
- [Sprint 21 Roadmap](docs/progress/sprints/sprint-21.md) — UX Phase C+D, n8n/OpenBot activation & multi-day paper burn-in
- [Gaps Analysis](docs/audits/gaps.md) — Full audit of all known gaps (Critical / Important / Nice-to-have)
- [Implementation Plan](docs/planning/implementation-plan.md) — 3-phase plan to close all gaps (Sprints 20–24+)
- [Trader Platform Roadmap](docs/planning/trader-platform-roadmap.md) — Complete trader ecosystem architecture & specs
- [AI Agents, OpenBot, ADK & n8n Plan](docs/planning/n8n-and-next-phases-plan.md) — OpenBot Routines, Google ADK, n8n & MCP architecture
- [Final Audit Verdict](docs/audits/audit-verdict.md) — Subsystem scorecard, remaining gaps & recommended enhancements
- [UI/UX Review & Improvement Plan](docs/audits/ui-ux-review.md) — Page-by-page flow map, benchmark scorecard (Hyperliquid, Binance, TradingView), P1-P3 findings & UX backlog
- [Kronos AI + NSE ML Pipeline](docs/architecture/kronos-ai-pipeline.md) — Free GPU (Kaggle `T4 × 2`) fine-tuning, NSE LightGBM meta-model & real-cash rollout gates
- [Authentication, Passkeys & Sessions](docs/architecture/auth-passkeys-and-sessions.md) — Device-aware WebAuthn Passkeys (Face ID / Touch ID / Windows Hello), TOTP 2FA, session lifetimes & device strategy
- [Disaster Prevention, Management & Recovery (DP/DM/DR)](docs/architecture/disaster-recovery.md) — 3-pillar resilience architecture: split-brain prevention, engine dead-man switch circuit breaker, startup reconciliation, and WAL PITR
- [Strategy & Discipline Roadmap](docs/planning/strategy-and-discipline-roadmap.md) — Strategy execution discipline & trader workflow enhancements

## Quick Start

### Prerequisites
- [Bun](https://bun.sh) >= 1.3.0
- PostgreSQL (Neon serverless or local Postgres)
- Groww API credentials (with TOTP) and/or Upstox API credentials (`UPSTOX_ANALYTICS_TOKEN` / `UPSTOX_ACCESS_TOKEN`)

### Setup

```bash
# Clone and enter workspace
git clone https://github.com/CVSCharan/ai-trading-monolith.git
cd ai-trading-monolith

# Install all workspace dependencies
bun install

# Setup environment variables
cp .env.example .env
# Edit .env with your DATABASE_URL, BETTER_AUTH_SECRET, ENCRYPTION_MASTER_KEY, etc.

# Database migrations & on-demand seeding
bun run db:seed    # Seeds default instruments, strategy templates & cost models
# bun run db:reset # Resets & re-seeds DB (safe in development)

# Start all microservices in watch mode (Web :5173, API :3000, Engine :3001)
bun run dev
```

### Monorepo CLI Commands

```bash
# Run unit tests across all packages
bun test

# Typecheck all 5 workspace packages via Turborepo
bun run typecheck

# Build all packages for production
bun run build

# Standalone database management
bun run db:seed   # Seed default database fixtures
bun run db:reset  # Truncate tables and re-seed (guarded by ALLOW_PROD_RESET)
```

## Strategy, Intelligence & Risk Architecture

**Multi-Strategy Quantitative Engine (`INDEX_OPTIONS` & `EQUITY_CASH`)**
- **Strategies**: `EMA_9_21` Crossover, Opening Range Breakout (`ORB_BREAKOUT`), `VWAP_PULLBACK`, and `RSI_MEAN_REVERSION`.
- **Timeframes**: 5m, 15m, 30m (resampled from 1m ticks, aligned to 09:15 IST).
- **Execution Windows**: Configurable entry window (09:30–11:30 IST).
- **Square-Off Invariant**: Mandatory unconditional square-off at **15:00 IST**.
- **Execution Modes**: Deep ITM Buy (`DEEP_ITM_BUY`), ATM Buy (`ATM_BUY`), ATM Sell (`ATM_SELL`), plus Cash Equity (`EQUITY_CASH`).
- **Pre-Trade Risk Checks**: Daily loss threshold, position limits, per-trade option stop-loss, and lot bounds.
- **Kill Switch**: Disarm-first emergency stop with bounded marketable limit order cleanup (`EMERGENCY_LIMIT_BUFFER_PCT`).

**Trader Ecosystem & UI Architecture**
- **Market Pulse & AI (`/pulse`)**: Scheduled RSS + NSE India VIX / FII-DII ingestion (`08:30 IST`, `30m` intraday, `15:35 IST` EOD scorecard) with AI/deterministic sentiment & regime classification.
- **Zero-to-Trader Academy (`/academy/:section`)**: 7-module progressive trading handbook (Curriculum, Strategy Mechanics, Cross-Verify Protocol, Greeks, Interactive Verifier, Regulatory Invariants, and Nomenclature & IDs glossary) with DB-persisted progress & sticky right-hand module rail.
- **Settings & Security (`/settings/:section`)**: Sub-page navigation for Brokers (Groww & Upstox), Risk Guardrails, and Security & 2FA (TOTP + Passkeys & Biometric Devices) with sticky Operator Readiness rail.
- **Standardized Layout & 3D Backdrop**: `PageFrame` (`workspace` / `split` / `reading`) layout patterns, collapsible sidebar sub-menus with `Cmd/Ctrl+K` palette navigation, and a lazy-loaded Three.js live OHLC ticks & 9/21 EMA crossover backdrop (`QuantFieldCanvas`).
- **Watchlist & Price Alerts**: Live LTP quotes and `ABOVE`/`BELOW` price alerts per pinned symbol.
- **Trade Auditor & Journal (`/trade-auditor`)**: Trade-by-trade candlestick inspection with setup, emotion, and rule-adherence journaling.

## Security & Regulatory Compliance

- **Decoupled Database Seeding**: Server startup never unconditionally overwrites database state; seeding is strictly on-demand.
- **Device-Aware WebAuthn Passkeys & Post-Login Enrollment**: Supports Face ID / Touch ID / Android Biometrics on mobile and Touch ID / Windows Hello / hardware keys on desktop via `@simplewebauthn/server`, with an Upstox-style post-login enrollment prompt and `/settings/security` device management.
- **Operator 2FA Step-Up (`S19-005`)**: Live trading activation strictly requires an RFC 6238 TOTP verification code from an authenticator app (Google Authenticator, Authy, 1Password), verified against encrypted master-key records in PostgreSQL.
- **Durable Live Audit Trail (`S19-009`)**: Every live order is recorded in `live_fills` with deterministic UUID idempotency keys, and open positions are tracked in `live_positions`.
- **Startup Reconciliation (`S19-010`)**: Multi-broker position state is reconciled and hydrated from PostgreSQL before market data feeds and schedulers start.
- **NSE Circular INSP77559 (`S19-012`)**: Mandates pre-registered Static IPs for automated retail orders, algo order tagging (`X-Algo-Name`, `tag: ai_trader_algo`), and prohibition of naked market orders.
- **Envelope Encryption**: Broker credentials and 2FA secrets encrypted at rest via AES-256-GCM.
- **Live Trading Safety Invariant**: Live capital deployment remains strictly locked (`ENABLE_LIVE_TRADING=false`) until all regulatory and broker-integration requirements pass.

## License

Private — Internal Use Only
