# Sprint 20 — Production Rollout, Auth Hardening, UX Triage & AI Agents Foundation

**Sprint Dates**: 2026-12-17 → 2026-12-22  
**Status**: ✅ Completed (`main` through PR #26)  
**Theme**: Live hybrid ₹0 production rollout (Vercel + Render Free + Oracle Always Free Static-IP Engine), auth/cookie hardening, cold-start UX, Market Pulse triage, and AI Agents foundation (Scoped Bearer + Signed Webhook + MCP).

---

## Completed Deliverables

### S20-001 — E2E & Component Testing (PRs #2, #4, #5, #6) ✅
- Added Playwright smoke E2E (`*.e2e.ts`) + authenticated E2E fixtures (`MAX_ACTIVE_SESSIONS` serial handling).
- Added happy-dom component tests (`apps/web/test/components.test.tsx`) and `FlashNumber` / density / sortable table extensions.

### S20-002 — Docker Hardening & Host Telemetry Alerts (PRs #3, #17, #18, #19) ✅
- Verified multi-stage Docker builds (`apps/api/Dockerfile`, `apps/engine/Dockerfile`) and `docker-compose.dev.yml`.
- Consolidated `AlertingService` in `packages/shared`, added host disk/RAM/load to `/health` + `HOST_DISK_PRESSURE` / `HOST_MEMORY_PRESSURE` watchdog (80% WARN / 90% CRIT).
- Added `.github/workflows/docker-publish.yml` to build & push `linux/amd64` `ai-trader-engine` images to GHCR.

### S20-003 — Hybrid ₹0 Production Deployment ✅
- **Web (`apps/web`):** Live on Vercel at `https://ai-trader.charan-cvs.dev/` with `VITE_API_URL` & `VITE_WS_URL`.
- **API (`apps/api`):** Live on Render Free (`https://ai-trader-api-jpl9.onrender.com`) connected to Neon Postgres.
- **Engine (`apps/engine`):** Live on Oracle Always Free (`129.225.122.202`, `VM.Standard.E2.1.Micro`, 4 GiB swap, Reserved Static IPv4, `ENABLE_LIVE_TRADING=false`, Docker log rotation `10m×3`).

### S20-004 — Auth Race Fix, Cold-Start Gate & UX Phase A+B (PRs #21, #22, #23, #24) ✅
- Fixed `AuthContext.refetch()` async race condition (`Maybe Later` & login bounce) and defaulted `credentials: 'include'` in `fetchJson`.
- Added `BackendWakeGate` preflighting `/health` with elapsed timer & rotating tips during free-tier cold starts.
- Added collapsible `PageGuide` + `InfoTip` across 7 core pages and overhauled `MarketPulsePage` (AI Brief + Regime guide + Top 3 Must-Read + triage tabs).

### S20-005 — AI Agents Foundation (PRs #25, #26) ✅
- Updated `docs/planning/n8n-and-next-phases-plan.md` covering OpenBot Routines, Google ADK, n8n, and MCP.
- Implemented scoped Bearer API keys (`BOT_API_KEY` / `BOT_API_KEYS`), HMAC-signed `POST /api/webhooks/bot`, and zero-dep `packages/mcp-server` (`7` tools).
