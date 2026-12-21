# Sprint 21 — UX Simplification (Phase C+D), Live AI Scrapers & Paper Burn-In

**Sprint Dates**: 2026-12-22 → Planned  
**Status**: 🔵 Planned / Next  
**Theme**: Complete Groww/Kite-style UX simplification across Dashboard/Desk/Settings, activate n8n/OpenBot news & Telegram pipelines, and execute multi-day paper burn-in on `129.225.122.202`.

---

## Planned Tickets

### S21-001 — UX Phase C: Command Center & Desk Density Simplification ⏳
- Streamline `DashboardPage` to a 3-second scan hierarchy (4-metric hero strip, 1 primary focus panel, secondary cards moved into tabs).
- Reduce `DeskPage` visual noise and surface plain-English order/position status explanations.

### S21-002 — UX Phase D: Settings Split & Guided Workflows ⏳
- Split `SettingsPage` (915 lines) into focused sub-tabs (`Brokers`, `Security & Passkeys`, `Risk Guardrails`, `Appearance`).
- Add plain-English labels alongside quant terms in Strategy Builder & Backtest Results.

### S21-003 — AI Agents Activation (Render + n8n / OpenBot / MCP) ⏳
- Configure `BOT_API_KEY`, `BOT_WEBHOOK_SECRET`, and `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` on Render & Oracle VPS.
- Connect n8n / OpenBot news scraper to `POST /api/webhooks/bot` (`news_batch`) and set up external `/health` uptime ping during IST market hours.

### S21-004 — Multi-Day Paper Burn-In & NSE Static IP Readiness ⏳
- Register `129.225.122.202` static IPv4 in Groww & Upstox developer consoles (SEBI INSP77559).
- Run multi-day paper burn-in with `ENABLE_LIVE_TRADING=false`, verifying watchdog, startup reconciliation, and EOD fill sync before any live enablement.
