# Latest Session Handoff

**Updated:** 2026-12-31 03:45 IST
**Repository `main`:** `bc3729d` (branch `docs/s29f-evidence-issue51-audit`)

## Current Verified State
- **Production Frontend:** Vercel `dpl_8jPQbza1wbdDcngmdmRw9WXc6L33` (`https://ai-trader.charan-cvs.dev`) — `HTTP 200` (`2026-12-31 IST`).
- **Production API:** Oracle VPS Release B `1324462` (`sha256:999b9382413e87a38b98a77e54985ae7504e23cbbf78f5b79198faaabceeee8d`) — `healthy`, `Restarts=0`, `OOM=false`, `HTTP 200` (`/health`, `db: connected`). App rollback image Release A `35c31fc` (`sha256:f81ee6c2c...`) retained on VPS.
- **Trading Engine:** `1d8d547` (`sha256:52fec4c58a3cf511fc7b63cb03daba6c6980b86b3044115b0a700fd1889b5166`) — `{"ready":true,"leader":true,"hostId":"engine-1"}`.
- **Database:** Neon Singapore `aged-lab-59772570` (`Groww-AI-Trading-SG-Rehearsal`, PG 18). Cold recovery: Ohio `square-term-39311899` + `/home/ubuntu/ai-trader-api/backups/ohio_pre_sg_cutover.dump` (`244,519 B`, `PGDMP`, `sha256=c088349cc432221971899caed1867b3718cf43b8c015a572c535badfb62db44e`).
- **VPS Access:** SSH `ai-trader` alias works via `ai-trader-vps.pem` (`ubuntu@129.225.122.202`). `ai-trader-monitor.service` active (`python3 /home/ubuntu/ai-trader-api/monitor.py`).
- **Safety Flags:** `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false`. Live trading remains `NO-GO`.

## What This Session Completed
1. Recovered authorized VPS access (`ssh ai-trader`) and verified `ai-trader-monitor.service` active.
2. Exported monitoring log to [docs/audits/s29-f/s29f_post_release_b_soak.jsonl](../audits/s29-f/s29f_post_release_b_soak.jsonl) (`1,890` lines; post-Release-B window so far `116` samples / `~2h`, `0` non-200 web/health, `health p95=115.2 ms`, `0` restarts/OOMs). Full 24h post-Release-B window completes `2026-12-31T21:13 UTC` (`2027-01-01 02:43 IST`).
3. Ran 200-request paced auth benchmark (`250ms` spacing): `176/200` `200` (`88.0%`), `24 x 429` expected rate-limiting, `0` 5xx, `p50=120.8 ms`, `p95=385.4 ms`, `p99=516.5 ms`, `max=701.2 ms`.
4. Wrote advisory-by-advisory Issue #51 assessment at [docs/audits/issue-51-assessment.md](../audits/issue-51-assessment.md), verified deployed container images (`zod@4.6.7` runtime, `zod@3.25.76` only under Scalar/Swagger UI `@scalar/themes`, `/api-docs` public `HTTP 200`), and recorded backup finding: `ohio_pre_sg_cutover.dump` is `-rw-r--r-- root:root` (world-readable, unencrypted), `sha256=c088349c...`.
5. Added canonical release manifest [docs/releases.json](../releases.json), refactored `scripts/validate-docs.ts` off hardcoded commits, and added a 6th regression test (manifest reconciliation).
6. Confirmed UX Phases C+D (S21-001/002) already implemented (`InfoTip`, `PageGuide`, `SettingsRail`, 4-tab `SettingsPage`).

## Next Priorities for the Next Session
1. Re-export the full 24h post-Release-B `S29-F` soak after `2026-12-31T21:13 UTC` and verify `0` gaps/non-200s across the full 24h window.
2. Remediate backup permissions/encryption (`chmod 600` / GPG) and apply Issue #51 overrides (`cross-spawn`, `minimatch`, `esbuild`, `@scalar/types`) + restrict `/api-docs` on an isolated branch.
3. Verify official NSE exchange trading calendar and start `S29-G` 5-session qualification (`09:15–15:30 IST`); evaluate CSP enforce toggle (`S30-07`).
