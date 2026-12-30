# Risk Register

**Last Updated:** 2026-12-31 03:08 IST

| ID | Risk | Severity | Likelihood | Status | Current Mitigation & Owner Action |
|---|---|---|---|---|---|
| R-01 | **Render API suspended (`HTTP 503` UNAVAILABLE)** — free instance allowance exhausted | Medium | Realized | Mitigated | Primary API migrated to Oracle VPS (Option B). Render kept suspended; not a rollback target. |
| R-02 | **Five IST market-session paper qualification (`0/5`) incomplete & 24h post-Release-B soak in progress** | High | Active | Open | Live trading remains hard-disabled (`ENABLE_LIVE_TRADING=false`). Complete 5 consecutive `09:15–15:30 IST` paper sessions and full 24h post-Release-B soak (`2026-12-31T21:13 UTC`) before any live gate review. |
| R-03 | **Single-VPS HA limitation** (Oracle Always Free `952 MiB` RAM hosts API + Engine + Caddy) | Medium | Medium | Accepted (₹0/mo) | Strict container memory limits, `0` restarts/`0` OOMs verified, local app rollback image (`sha256:f81ee6c2c...`) retained on VPS. |
| R-04 | **Issue #51 dependency advisories (`7` in `bun audit`)** | Low | Low | Open | Direct `api` & `engine` `zod` verified at `4.6.7` (patched). Remaining advisories are dev-only (`eslint`, `drizzle-kit`) or Swagger UI theme types (`@scalar/themes` -> `zod@3.25.76`). |
| R-05 | **Neon Free project quota (`10/10` projects used), Ohio rollback divergence & backup hygiene** | Medium | High | Monitored | Singapore (`aged-lab-59772570` / `Groww-AI-Trading-SG-Rehearsal`) is active production; Ohio (`square-term-39311899`) is cold recovery only. Finding: `ohio_pre_sg_cutover.dump` is unencrypted and `-rw-r--r-- root:root` (world-readable) — remediate permissions/encryption before relying on it. |
| R-06 | **Burst `/api/auth/get-session` `429` (`24/200` in 200-req paced run)** | Low | Medium | Verified | Global limiter (`300 req/min`) operating as designed; `176/200` `200` (`88.0%`), `24 x 429`, `0` 5xx, `p50=120.8 ms`, `p95=385.4 ms`, `p99=516.5 ms`, `max=701.2 ms`. Do not weaken limiter. |
| R-07 | **Engine running older image (`1d8d547`) vs API (`1324462`) & `main` (`bcbbf5d`)** | Medium | Active | Controlled | Intentionally preserved healthy standalone engine (`{"ready":true,"leader":true,"hostId":"engine-1"}`) with `USE_DURABLE_ORDER_INTENTS=false`. Upgrade in dedicated engine gate. |
