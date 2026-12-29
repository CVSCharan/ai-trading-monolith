# S29-E — Controlled Frontend Cutover & Post-Cutover Qualification Evidence

> **Status:** `CONDITIONAL PASS` (Paper-trading workload only; `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false`)
> **Production Deployment:** `dpl_JCJ79zdv8Y2EX3GERFYwRg5g2xFP` (`https://ai-trading-okoybb4jw-cvs-charans-projects.vercel.app`, alias `https://ai-trader.charan-cvs.dev`)
> **Previous Production Deployment:** `dpl_GkksitZiEoUTHdD3CX5RYZqLMjP4` (configured against suspended Render API)
> **Observation Window (UTC):** `2026-12-29T14:16:55.622725+00:00` → `2026-12-29T15:17:01.774730+00:00` (`3606.1s`)

## Artifacts in This Directory
- [s29e4_soak.py](file:///Volumes/CVS%20Sandisk%201TB%20SkyBlue/AI%20Trading/groww-ai-trading-monolith/docs/audits/s29-e/s29e4_soak.py) — Post-cutover soak script
- [s29e4_soak.jsonl](file:///Volumes/CVS%20Sandisk%201TB%20SkyBlue/AI%20Trading/groww-ai-trading-monolith/docs/audits/s29-e/s29e4_soak.jsonl) — Raw 61-sample log (33 connected, 28 missed during client sleep/Wi-Fi drop)
- [verify_preview_e2e.mjs](file:///Volumes/CVS%20Sandisk%201TB%20SkyBlue/AI%20Trading/groww-ai-trading-monolith/docs/audits/s29-e/verify_preview_e2e.mjs) — Playwright E2E verification script (run against both isolated preview and `https://ai-trader.charan-cvs.dev`)

## Honest Observation Summary
- **Connected Samples:** `33/61` (`1–21`, `50–61`); **Missed Samples:** `28/61` (`22–49`, `14:37:55Z` → `15:04:56Z` due to local workstation sleep/network drop — NOT classified as passing checks).
- **Server Continuity Proof:** Host `uptime -s` = `2026-12-21 16:35:00`; `ai-trader-api`, `ai-trader-caddy`, and `ai-trader-engine` recorded `0` restarts and `OOMKilled=false` across the full window.
- **Connected Results (`33/33`):** `web=200`, `health=200`, `unauth=401`, `0` 5xx, `engine_ready=True`, `engine_leader=True`.
- **Latency (`33` connected samples):** `/health` `min 285.8 ms`, `p50 308.7 ms`, `p95 540.3 ms` (exceeded `500 ms` threshold; investigated in S29-F.2 / Sprint 30-A as `~235 ms` VPS→Neon `us-east-2` RTT + client RTT).
- **Headroom:** RAM `min 39.6%` (`377 MiB`) / `avg 40.7%` (`387.2 MiB`), swap `158 MiB` (`si=0, so=0`), CPU `avg 3.8%` / `max 17.0%`, disk `22%`.
