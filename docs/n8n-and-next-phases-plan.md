# Architecture Decision: AI Agents, OpenBot, Google ADK, n8n & MCP Integration

> **Role:** Principal Quant Systems & AI Integration Architect  
> **Updated:** 2026-12-22

---

## 1. Non-Negotiable Safety Boundary

**AI Agents = Research, Scraping, Market-Move Attribution, Alerting & Strategy Drafting ONLY.**  
**`apps/engine` = Deterministic Execution ONLY.**

| Surface | Allowed for AI Agents? | Reason |
|---|---|---|
| **Trading Engine (`apps/engine`)** — ticks, 5m bars, `LiveTradingEngine`, Stop-Loss, Kill Switch | **NO (Forbidden)** | Execution requires sub-second deterministic latency, PostgreSQL ACID state, idempotency keys, and static-IP compliance (SEBI/NSE INSP77559). |
| **Broker Credentials & Live Order Routes (`/api/live/*`, `/api/groww/*`, `/api/upstox/*`)** | **NO (Forbidden)** | Agents never hold broker keys or place live orders. |
| **News, Regime, Option Chain, Backtests, & `DRAFT` Strategies** | **YES (Advisory + Sandboxed)** | Agents can classify news, explain market moves, run walk-forward backtests, and save `DRAFT` strategies for **Paper** testing and human approval. |

---

## 2. Which Agent Platform for Which Job?

All modern agent tools converge on **MCP (Model Context Protocol)** + **HTTP/Webhooks**. Building one clean API + MCP surface lets every tool below plug into the same backend:

| Platform | What It Is | Built-in Scheduler? | Best Fit in This Project |
|---|---|---|---|
| **OpenBot** (`open.bot` / AG-UI) | Self-hosted agent workspace & harness (BYO LLM, isolated workspaces, MCP tools) | **Yes — "Routines"** (cron expressions & natural-language schedules with overlap policies) | **Autonomous daily ops:** `08:30 IST` Pre-Market Brief, `15:40 IST` EOD Trade Journal Audit, and periodic Health Sentinel |
| **Google ADK** (`@google/adk` / `google-adk`) | Open-source **code-first** multi-agent SDK (TypeScript & Python) with native `McpToolset` | External (Cloud Scheduler / cron / Temporal durable workflows) | **Custom quant pipelines in code:** multi-agent Market-Move Attribution (Price/OI + News + Journal) and Strategy-Drafting evaluator loops |
| **n8n** | Visual workflow automation & scraper | **Yes** (native Cron / Interval nodes) | **Scraping & delivery:** NSE corporate filings, RBI/SEBI RSS, Moneycontrol/ET feeds, and Telegram/WhatsApp/Discord fan-out |
| **OpenCode / Antigravity / Claude** | Interactive coding & research agents | On-demand interactive | **AI Algo Creator:** describe a setup in plain English → agent drafts `StrategyConfig`, runs backtest + walk-forward via MCP, saves `DRAFT` |

---

## 3. The 3 AI Power-Tools

### A. Regular AI News & Catalyst Scraper (n8n / OpenBot Routine → `Market Pulse`)
- **Schedule:** Every 15–30 min during market hours (`08:15–15:45 IST`).
- **Sources:** NSE Corporate Announcements, RBI/SEBI circulars, Moneycontrol / ET / LiveMint RSS, India VIX & FII/DII flows.
- **AI Classification:** Extract `impactLevel` (`HIGH` / `MEDIUM` / `LOW`), `eventType` (`EARNINGS`, `POLICY`, `ORDER_WIN`, `MACRO`), `affectedSymbols`, and a 1-line *"Why it matters for price action"*.
- **Output:** Posts normalized JSON to an HMAC-signed inbound webhook (`POST /api/webhooks/bot`), powering Market Pulse's **Top 3 Must-Read Today** digest and Telegram alerts for `HIGH`-impact watchlist events.

### B. Market Movement & Regime Capture Analyst (Google ADK / OpenBot + MCP)
- **Inputs:** `candles_1m`, Option Chain OI/PCR/Max Pain, `market/regime`, timestamped news catalysts, and `trades` + `trade_journal`.
- **Outputs:** Post-move attribution (*"What drove today's NIFTY/BANKNIFTY spike?"*) and EOD regime performance analysis (*"Which setups worked in `TRENDING_BULLISH` vs failed in `CHOPPY`?"*).

### C. AI Algo Strategy Creator (Interactive MCP / ADK)
1. User describes a rule in plain English (e.g., *"9/21 EMA breakout on BANKNIFTY when ADX > 22 and PCR > 1.05, skip 09:15–09:30"*).
2. Agent maps it to `packages/strategy-core`'s schema.
3. Agent calls `POST /api/backtest/run` + `POST /api/backtest/walk-forward`.
4. Agent reports Win Rate, Profit Factor, Max Drawdown, and Walk-Forward Efficiency — and saves a **Paper-only `DRAFT`** (`POST /api/strategies`) for human review.

---

## 4. Required Backend Enablers (Next Implementation Track)

1. **Scoped Service-Account Bearer API Keys (`apps/api`):**
   - Replaces 7-day expiring browser cookies (`MAX_ACTIVE_SESSIONS = 3`) for n8n, OpenBot, Google ADK, and MCP clients, with explicit read/draft scopes (`news:write`, `research:read`, `strategy:draft`).
2. **Signed Inbound Webhook (`POST /api/webhooks/bot`):**
   - HMAC-SHA256 signature verification (`X-Webhook-Signature`), timestamp replay window (`±5m`), and Zod validation so n8n/OpenBot can push classified news safely.
3. **Shared MCP Server (`packages/mcp-server`):**
   - Exposes `get_market_regime`, `get_option_chain`, `get_news_brief`, `run_backtest`, `walk_forward`, `save_strategy_draft`, and `audit_trades` to **OpenBot**, **Google ADK**, **OpenCode**, **Claude**, and **Antigravity**.
