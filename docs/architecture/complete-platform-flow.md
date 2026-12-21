# Complete Platform & Sidecar Flow (`ai-trading-monolith`)

> **Status:** Authoritative End-to-End Guide & Flow Audit (2026-11-29)  
> **Scope:** Control Plane (`apps/api`), Static-IP Engine (`apps/engine`), Strategy Core (`packages/strategy-core`), Kronos AI Sidecar (`services/kronos-api`), Optional n8n Webhook Sidecar, and Kaggle GPU Training Loop.

---

## 1. End-to-End Daily & Lifecycle Flow

```mermaid
flowchart TD
    A["08:30 IST · Pre-Market Brief (apps/api news-scheduler)"] --> B["Market Pulse UI (/pulse) + Optional Kronos Cone (/api/ai/forecast)"]
    B --> C["NSE/BSE Scanner (/api/market/scanner): Penny / Smallcap / New IPOs"]
    C --> D["Strategy Builder (/strategy/builder) + Backtest (/backtest)"]
    D --> E{"09:15 IST · Market Open (TradingScheduler)"}
    E --> F["Live Ticks (Upstox V3 / Groww) → LiveBarAggregator (Bad-Tick Filter)"]
    F --> G["AlertEvaluatorService → User Price Alerts (WS + Telegram/Webhook)"]
    F --> H["Bar Close (5m/15m/30m) → strategy-core (EMA 9/21, ORB, VWAP, RSI)"]
    H --> I{"Execution Mode"}
    I -->|"Paper Mode"| J["PaperTradingEngine (Simulated Fills + Indian STT/Slippage)"]
    I -->|"Live Mode (2FA + ENABLE_LIVE_TRADING=true)"| K["LiveTradingEngine (Static-IP VPS · 1% Limit · Option SL)"]
    K --> L["BrokerOrderSyncService (Fill Stream + 10s Poll Reconciliation)"]
    J & K --> M{"15:00 IST Square-Off"}
    M -->|"productType = MIS"| N["Mandatory Intraday Close (Zero Overnight Risk)"]
    M -->|"productType = NRML / CNC"| O["Hold Positional F&O / Equity Delivery Overnight"]
    N & O --> P["15:35 IST · EOD Scorecard + Trade Auditor + Portfolio Analytics"]
```

---

## 2. Where & When to Use Every Service and Sidecar

| Component / Sidecar | Port / Host | When to Use | What It Does & Safety Boundary |
|---|---|---|---|
| **Web Terminal** (`apps/web`) | `:5173` (Vite / Vercel) | Always (User UI) | Dashboard, Market Pulse, Penny/IPO Scanner, Strategy Builder, Backtests, Paper/Live Desks, Trade Auditor, Academy. |
| **Control Plane API** (`apps/api`) | `:8000` / `:3000` | Always (Auth & APIs) | Better Auth + 2FA, Backtest worker (`SKIP LOCKED`), News scheduler, Broker proxies (Margins/Holdings/Positions/Option Chain), WS gateway (`NOTIFY trading_events`). |
| **Static-IP Engine** (`apps/engine`) | `:8001` / `:3001` (VPS) | Live & Paper Trading | Holds broker WS feeds, evaluates `price_alerts`, runs `strategy-core` on closed bars, executes `MIS`/`NRML`/`CNC` orders with SEBI INSP77559 tagging & static IP. |
| **Kronos AI Sidecar** (`services/kronos-api`) | `:8002` (Python 3.11) | **Optional** (Research & Confluence) | Serves `P10`/`P50`/`P90` Monte Carlo forecast cones via `/predict`. **Fail-open:** if offline, `ai-trading-monolith` runs deterministic strategies uninterrupted. |
| **Kaggle `T4 × 2` Pipeline** (`kaggle_finetune_nse.py`) | Cloud (30h/wk free) | **Offline Research** (Weekly/Monthly) | Fine-tunes `Kronos-small` on multi-year paginated NSE CSVs (`scripts/backfill-nse-candles.ts`) + trains LightGBM regime filter before Walk-Forward promotion. |
| **n8n Sidecar** (External) | Webhook (`ALERT_WEBHOOK_URL`) | **Optional** (Notifications) | Receives signed/structured trade, price-alert, and lifecycle webhooks from `AlertingService` for WhatsApp/Slack/Email fan-out. **Never** in order execution path. |

---

## 3. Flow Audit: What Is 100% Wired vs. Gaps Found

Auditing every hop from UI $\rightarrow$ API $\rightarrow$ Engine $\rightarrow$ Broker $\rightarrow$ Sidecar revealed the exact current state:

### ✅ Fully Wired & Verified End-to-End
1. **Auth, RBAC, 2FA & Security:** Better Auth sessions, `DEMO` read-only guards, Operator TOTP 2FA on `/api/live/enable`, AES-256-GCM broker credentials, OWASP headers, immutable `audit_logs` DB trigger, Upstash Redis rate limiting.
2. **Real-Time Data & Alerts Bridge:** `apps/engine` (`MarketDataService` + `AlertEvaluatorService`) $\rightarrow$ `pgClient.notify('trading_events')` $\rightarrow$ `apps/api` (`wsManager.startPostgresBridge()`) $\rightarrow$ user-scoped WebSockets (`price_alerts`, `market_alerts`, `ticks`, `signals`).
3. **Broker Account & Portfolio Views:** `/api/groww/{margins,holdings,positions}`, `/api/upstox/{margins,holdings,positions}`, and `/api/trades/analytics` wired into `LiveTradingPage` and `DashboardPage`.
4. **Multi-Universe Scanner & Backfill:** `/api/market/scanner` (Penny Stocks, Smallcaps, SME/New IPOs) in `MarketPulsePage`, plus `scripts/backfill-nse-candles.ts` for paginated Jan 2022+ downloads.
5. **Kronos AI UI Integration:** `GET /api/ai/forecast` $\rightarrow$ `services/kronos-api` $\rightarrow$ `MarketPulsePage` Forecast Cone card (fail-open).
6. **Engine Heartbeat Watchdog & Circuit Breaker (`✅ Wired`):** 5-second watchdog in `apps/api/src/services/engine-watchdog.ts`, WebSocket channel `engine_status`, global `EngineCircuitBreakerBanner.tsx` in `AppShell.tsx`, and automatic 503 order rejection when the engine is disconnected.
7. **Identifier-First Passkeys & Device Registry (`✅ Wired`):** Google/Upstox-style email-first WebAuthn authentication (`LoginPage.tsx`) with automatic biometric trigger, plus FCM-ready `user_devices` table tracking device IDs and sessions.

### ⚠️ Gaps Found & Remediated in the Complete Flow
1. **Live `EQUITY_CASH` (`CNC` / Penny / IPO) Exchange Routing (`✅ Fixed`):**
   - `LiveTradingEngine` now routes `contractType === 'EQUITY_CASH'` to `exchange: 'NSE'` (and `OPTIONS`/`FUTURES` to `'NFO'`) with `product: 'MIS' | 'NRML' | 'CNC'`.
2. **Engine-Side Kronos AI Confluence Hook (`⏳ Optional Phase 2`):**
   - `KRONOS_API_URL` is wired for the UI (`GET /api/ai/forecast`), while `apps/engine` awaits Kaggle NSE OOS validation before gating live entries.
3. **Runtime Wiring for `GAP-16` & `GAP-17` (`✅ Fixed`):**
   - Wired `StreamingATR` + `calculatePositionSize()` into `LiveTradingEngine.onBarClose()` and exposed `POST /api/backtest/walk-forward` + UI validation card in `BacktestResultsPage.tsx`.
4. **API News Brief Webhook Fan-Out (`⏳ Optional`):**
   - `apps/engine` (`AlertingService`) sends webhooks to `ALERT_WEBHOOK_URL` / Telegram, whereas `apps/api` (`news-scheduler.ts`) stores `08:30` / `15:35` briefs in PostgreSQL.

---

## 4. Next Optional Hardening
1. **Wire `KRONOS_API_URL` confluence check** into `apps/engine` once Upstox KYC approves and Kaggle NSE OOS benchmarks pass.
2. **Add `apps/engine` PostgreSQL single-leader advisory lock** (Split-brain prevention) per [Disaster Prevention, Management & Recovery (DP/DM/DR)](./disaster-recovery.md).
3. **PITR WAL archiving to S3/GCS** for cold database restoration drills.
