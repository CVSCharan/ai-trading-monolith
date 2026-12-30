# Risk Register

**Last Updated:** 2026-12-31 (IST)

| ID | Risk | Severity | Likelihood | Status | Current Mitigation & Owner Action |
|---|---|---|---|---|---|
| R-01 | **Render API suspended (`HTTP 503` UNAVAILABLE)** — free instance allowance exhausted | Medium | Realized | Mitigated | Primary API migrated to Oracle VPS (Option B). Render kept suspended; not a rollback target. |
| R-02 | **Five IST market-session paper qualification (`0/5`) incomplete** | High | Active | Open | Live trading remains hard-disabled (`ENABLE_LIVE_TRADING=false`). Complete 5 consecutive `09:15–15:30 IST` paper sessions before any live gate review. |
| R-03 | **Single-VPS HA limitation** (Oracle Always Free `952 MiB` RAM hosts API + Engine + Caddy) | Medium | Medium | Accepted (₹0/mo) | Strict container memory limits, `0` restarts/`0` OOMs verified, local rollback image (`sha256:f81ee6c2c...`) retained on VPS. |
| R-04 | **Issue #51 residual dev-only dependency advisories (6 remaining)** | Low | Low | Open | Production runtime dependencies clean; triage remaining 6 dev advisories in S30-06. |
| R-05 | **Neon Free project quota (`10/10` projects used)** | Medium | High | Monitored | Singapore (`aged-lab-59772570`) is active production; Ohio (`square-term-39311899`) retained temporarily for fallback before cleanup. |
| R-06 | **Burst `/api/auth/get-session` `429` rate-limiting (`43/200` in synthetic burst)** | Low | Medium | Open | Zero `5xx` errors; evaluate auth rate-limit threshold vs session caching in S30-07. |
| R-07 | **Engine running older image (`1d8d547`) vs API (`1324462` / `3fc8df6`)** | Medium | Active | Controlled | Intentionally preserved healthy standalone engine (`{"ready":true,"leader":true,"hostId":"engine-1"}`) with `USE_DURABLE_ORDER_INTENTS=false`. Upgrade in dedicated engine gate. |
