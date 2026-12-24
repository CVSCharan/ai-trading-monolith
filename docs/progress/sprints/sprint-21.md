# Sprint 21 — UX Simplification (Phase C+D), Live AI Scrapers & Paper Burn-In

**Sprint Dates**: 2026-12-22 → Planned  
**Status**: 🔵 Planned / Next  
**Theme**: Complete Groww/Kite-style UX simplification across Dashboard/Desk/Settings, activate n8n/OpenBot news & Telegram pipelines, and execute multi-day paper burn-in on `129.225.122.202`.

---

## Planned Tickets

### S21-001 — UX Phase C: Command Center & Desk Density Simplification ✅
- Streamlined `PortfolioBar` + `DashboardPage` with plain-English `InfoTip` tooltips (`Available Capital`, `Today's P&L`, `Profit Factor`, `Exposure`) and a 3-step Quick Start empty state (`Market Pulse` → `Backtest` → `Paper Trading`).
- Added `InfoTip` explanations on `DeskPage` (`Paper Cash`, `Paper Total Value`, `Paper Day P&L`).

### S21-002 — UX Phase D: Settings Split & Guided Workflows ✅
- Added horizontal `Brokers / Risk Guardrails / Security & 2FA / Appearance & Effects` tab bar and `PageGuide` on `SettingsPage` for 1-click navigation across mobile and desktop.

### S21-003 — AI Agents Activation (Render + n8n / OpenBot / MCP) ⏳
- Configure `BOT_API_KEY`, `BOT_WEBHOOK_SECRET`, and `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` on Render & Oracle VPS.
- Connect n8n / OpenBot news scraper to `POST /api/webhooks/bot` (`news_batch`) and set up external `/health` uptime ping during IST market hours.

### S21-004 — Multi-Day Paper Burn-In & NSE Static IP Readiness ⏳
- Register `129.225.122.202` static IPv4 in Groww & Upstox developer consoles (SEBI INSP77559).
- Run multi-day paper burn-in with `ENABLE_LIVE_TRADING=false`, verifying watchdog, startup reconciliation, and EOD fill sync before any live enablement.
