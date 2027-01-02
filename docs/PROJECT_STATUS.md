# AI Trader — Verified Project & Production Status

> **Last Reconciled:** `2027-01-02 06:30 IST`
> **Repository `main`:** `cfe7594` (PR #59 merged `2027-01-02 04:15 IST`)
> **Overall Release Verdict:** **`CONDITIONAL GO`** for paper-trading operations · **`NO-GO`** for live trading.

---

## 1. Verified Production Runtime Inventory

| Component | Deployed Commit / Version | Immutable Digest / Deployment ID | Safety Flags & Verified State |
|---|---|---|---|
| **Frontend (Vercel)** | `3fc8df6` (pre-PR #56 build) | `dpl_8jPQbza1wbdDcngmdmRw9WXc6L33` (`https://ai-trader.charan-cvs.dev`) | `HTTP 200` (`2026-12-31 IST`); CSP-Report-Only → `ai-trader-api.charan-cvs.dev` |
| **API (`ai-trader-api`)** | `1324462` (Release B / PR #50) | `ghcr.io/cvscharan/ai-trader-api@sha256:999b9382413e87a38b98a77e54985ae7504e23cbbf78f5b79198faaabceeee8d` | `HTTP 200` (`/health`, `db: connected`, `2026-12-31 IST`), `Restarts=0`, `OOM=false`, `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false` |
| **API Rollback (Release A)** | `35c31fc` (PR #54) | `ghcr.io/cvscharan/ai-trader-api@sha256:f81ee6c2c6ff31a8d42dd85cb87de1f6855ffdf5fa8e66f8e439658d5537a7ef` | Application rollback candidate cached locally on VPS |
| **Reverse Proxy (`ai-trader-caddy`)** | `caddy:2.8-alpine` | `sha256:af32e97399febea808609119bb21544d0265c58a02836576e32a2d082c262c17` | `running`, ports `80/443`, blocks `/metrics` & `/ready` (`403`) |
| **Engine (`ai-trader-engine`)** | `1d8d547` | `ghcr.io/cvscharan/ai-trader-engine@sha256:52fec4c58a3cf511fc7b63cb03daba6c6980b86b3044115b0a700fd1889b5166` | `running`, `127.0.0.1:3001`, `{"ready":true,"leader":true,"hostId":"engine-1"}` |
| **Primary DB (Neon Singapore)** | `PostgreSQL 18` (`Groww-AI-Trading-SG-Rehearsal`) | Project `aged-lab-59772570` (`aws-ap-southeast-1`, `free_v3`) | Authoritative production DB; `34` tables, `327` constraints, `87` indexes, bit-for-bit `md5` verified |
| **Cold Recovery DB (Neon Ohio)** | `PostgreSQL 18.7` | Project `square-term-39311899` (`aws-us-east-2`) | Retained cold recovery source + `ohio_pre_sg_cutover.dump` (post-cutover Singapore writes are NOT in Ohio; reconcile before any DB rollback) |
| **Render API (Legacy)** | Suspended | `https://ai-trader-api-jpl9.onrender.com` | `HTTP/2 503` (`x-render-routing: suspend`) — **UNAVAILABLE** |

---

## 2. Qualification & Performance Highlights
- **Pre-Release-A 25h Soak (`S29-F`):** `1,506/1,506` uninterrupted samples (`p95=293.0 ms` health, `0` restarts, `0` OOMs) → [s29f_24h_pre_release_a.jsonl](./audits/s29-f/s29f_24h_pre_release_a.jsonl).
- **Post-Release-C 60m Singapore Soak:** `69/69` uninterrupted samples (`p95=116.6 ms` health, `RAM headroom min 31.4%`, `0` restarts/OOMs) → [s29f_post_release_c_60m.jsonl](./audits/s29-f/s29f_post_release_c_60m.jsonl).
- **Post-Release-B Production Benchmark (`200` req/endpoint on VPS):**
  - `/api/market/sessions`: `200/200`, `p50=2.3 ms`, **`p95=7.0 ms`**
  - `/api/strategies`: `200/200`, `p50=100.9 ms`, **`p95=201.6 ms`**
  - `/api/trades/recent`: `200/200`, `p50=101.3 ms`, **`p95=130.0 ms`**
  - `/api/auth/get-session` (burst): `157/200` (`78.5%` success, `43` legitimate `429`, `0` 5xx), `p50=206.0 ms`, **`p95=234.0 ms`** → **Latency target achieved; reliability conditional.**
- **Post-Release-B Monitoring Export (`S29-F`, verified `2026-12-31 IST`):**
  - **Monitor log window (`2026-12-29T15:55` → `2026-12-30T22:52` UTC, `1,858` samples):** `web_200=1858/1858`, `health_200=1848`, `502=10` (all confined to `2026-12-30T19:36–19:45` UTC — the Release B rebuild restarts, not a runtime failure), `engine_ready=1848`, `restarts=0`, `oom=0`, `headroom_min=30.9%`, `gap_max=60.07s`.
  - **Post-Release-B window (since API container start `2026-12-30T21:13:44` UTC):** `116` samples exported → [s29f_post_release_b_soak.jsonl](./audits/s29-f/s29f_post_release_b_soak.jsonl) — `0` non-200 web/health, `health p95=115.2 ms`, `max=206.6 ms`, `headroom min=35.6%`, `0` restarts/OOMs.
  - **24-hour post-Release-B qualification status:** **IN PROGRESS** — only `~2h` elapsed at export (`2026-12-30T23:09 UTC`); full 24h window requires `2026-12-31T21:13 UTC` (`2027-01-01 02:43 IST`).
  - **Container telemetry:** API `Restarts=0 OOM=false`; Engine `Restarts=0 OOM=false`; `docker stats` headroom ≥ 35%.
  - **Backup checksum (`S29-F` recovery):** `ohio_pre_sg_cutover.dump` (244,519 B, `pg_dump` custom format, header `PGDMP`), `sha256=c088349cc432221971899caed1867b3718cf43b8c015a572c535badfb62db44e`; **finding:** file permissions `-rw-r--r-- root:root` (world-readable, unencrypted) — owner action required (`chmod 600` / GPG encryption).
- **Controlled Representative Auth Reliability Retest (`2026-12-31 IST`):** `15/15` paced requests → `HTTP 200` (`100%`, `0` 429, `0` errors; client `p50=304.5 ms`, `p95=3058.5 ms`).
- **200-Request Paced Auth Benchmark (`2026-12-31 IST`, `250ms` spacing):** `176/200` (`88.0%`), `24 x 429`, `0` 5xx, `0` errors, server `p50=120.8 ms`, **`p95=385.4 ms`**, `p99=516.5 ms`, `max=701.2 ms` (429s are expected `api-global` enforcement under sustained traffic; survival rate `100%`).
- **Issue #51 Security Triage (`bun audit` on `bc3729d`):** `7` advisories across `5` packages. Full advisory-by-advisory assessment → [docs/audits/issue-51-assessment.md](./audits/issue-51-assessment.md). Direct `apps/{api,engine,web,shared,strategy-core}` `zod` is patched (`4.6.7`, verified in deployed API image `zod@4.6.7`). The only production-reachable affected instance is the Swagger UI theme chain `@scalar/themes/@scalar/types/zod@3.25.76` reachable via `/api-docs`. `cross-spawn`, `minimatch`, `esbuild` are dev/CI/migration-only. `react-router` finding resolved (installed `7.18.8 ≥ 7.18.0`).
- **Issue #51 Remediation Merged (`cfe7594`, PR #59, `2027-01-02 04:15 IST`):** reduced `package.json` overrides to only `ws@^8.23.4` + `js-yaml@^4.3.3` (production `ws`/`js-yaml` DoS + dev advisories). CI #281 + engine/api image publish #19 (`ghcr.io/cvscharan/ai-trader-{api,engine}`, tags `:latest` and `:<sha>`) SUCCESS. **Deployment of the remediated images NOT yet performed** — qualification (S30-09) and release gates still `HOLD`.
- **S30-09 CI Runtime Qualification (audit):** evidence matrix at [docs/audits/s30-09/README.md](./audits/s30-09/README.md) — source gates automated; **container gates missing** (digest verification, runtime dep inventory, container CVE scan, in-container smoke, leadership isolation, resource measurement). Opened PR #60 (`docs/s30-09-ci-qualification`) with proposed additive workflow `.github/workflows/container-qualify.yml` + extended `scripts/smoke-test.ts` — `10/10` CI PASS, `MERGEABLE` `CLEAN`. Production deployment `HOLD` until isolated container evidence passes.

---

## 3. Sprint 29 Closure Matrix (`5/7` Active Tasks `DONE` / `VERIFIED`, **`OPEN`**)
Sprint 29 remains **OPEN** until all mandatory operational gates pass:
1. **`S29-F` (Post-Release-B 24-Hour Soak):** `IN_PROGRESS` — pre-Release-A `1,506/1,506` & post-Release-C `69/69` verified; post-Release-B export `116` samples (`~2h`, `0` non-200, `p95=115.2 ms`) exported to [s29f_post_release_b_soak.jsonl](./audits/s29-f/s29f_post_release_b_soak.jsonl); full 24h window completes `2026-12-31T21:13 UTC` (`2027-01-01 02:43 IST`).
2. **`S29-G` (Five Exchange Paper-Trading Sessions):** `IN_PROGRESS` (`0/5`) — awaits 5 live IST market sessions (`09:15–15:30 IST`); exchange calendar verification pending.
3. **`S30-06` (Issue #51 Security Triage):** Carried in Sprint 30 (`IN_PROGRESS`); advisory-by-advisory assessment at [docs/audits/issue-51-assessment.md](./audits/issue-51-assessment.md), remediation via overrides + `/api-docs` restriction.
