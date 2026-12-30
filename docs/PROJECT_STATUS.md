# AI Trader — Verified Project & Production Status

> **Last Reconciled:** `2026-12-31 03:08 IST`
> **Repository `main`:** `bcbbf5d` (PR #56 merged; distinct from deployed component commits below)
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
  - `/api/auth/get-session` (burst): `157/200` (`78.5%` success, `43` legitimate `429` from `api-global` `300 req/min` limiter, `0` 5xx), `p50=206.0 ms`, **`p95=234.0 ms`** → **Latency target achieved; reliability qualification conditional.**
- **Controlled Representative Auth Reliability Retest (`2026-12-31 IST`):** `15/15` paced requests (`200ms` spacing) to `https://ai-trader-api.charan-cvs.dev/api/auth/get-session` returned `HTTP 200` (`100%` success, `0` `429`, `0` errors; client-side `p50=304.5 ms`, `p95=3058.5 ms`).
- **Issue #51 Security Triage (`bun audit` on `bcbbf5d`):** `7` advisories remaining (`cross-spawn@7.0.6` under `eslint`, `minimatch@3.1.5`/`9.0.9` under `eslint`/`@typescript-eslint`, `esbuild@0.18.20` under `drizzle-kit`, and transitive `zod@3.25.76` inside `@scalar/themes/@scalar/types` only; direct `apps/engine` & `apps/api` `zod` is patched `4.6.7`).

---

## 3. Sprint 29 Closure Matrix (`5/7` Active Tasks `DONE` / `VERIFIED`, `OPEN`)
Sprint 29 remains **OPEN** until all mandatory operational gates pass:
1. **`S29-F` (Post-Release-B 24-Hour Soak):** `IN_PROGRESS` — `ai-trader-monitor.service` running autonomously on VPS; export after 24h window on Release B + Singapore.
2. **`S29-G` (Five Exchange Paper-Trading Sessions):** `IN_PROGRESS` (`0/5`) — awaits 5 live IST market sessions (`09:15–15:30 IST`).
3. **`S30-06` (Issue #51 Security Triage):** Carried in Sprint 30 (`IN_PROGRESS`); `7` advisories triaged (`zod@4.6.7` verified in `api`/`engine`, `6` dev/transitive advisories remaining).
