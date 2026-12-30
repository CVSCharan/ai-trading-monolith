# AI Trader — Verified Project & Production Status

> **Last Reconciled:** `2026-12-31 IST` (`main` @ `3fc8df6`)
> **Overall Release Verdict:** **`CONDITIONAL GO`** for paper-trading operations · **`NO-GO`** for live trading.

---

## 1. Verified Production Runtime Inventory

| Component | Version / Commit | Immutable Digest / Deployment ID | Safety Flags & State |
|---|---|---|---|
| **Frontend (Vercel)** | `3fc8df6` (`main`) | `dpl_8jPQbza1wbdDcngmdmRw9WXc6L33` (`https://ai-trader.charan-cvs.dev`) | `Ready`; CSP-Report-Only → `ai-trader-api.charan-cvs.dev` |
| **API (`ai-trader-api`)** | `1324462` (Release B / PR #50) | `ghcr.io/cvscharan/ai-trader-api@sha256:999b9382413e87a38b98a77e54985ae7504e23cbbf78f5b79198faaabceeee8d` | `running`, `Restarts=0`, `OOM=false`, `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false` |
| **API Rollback (Release A)** | `35c31fc` (PR #54) | `ghcr.io/cvscharan/ai-trader-api@sha256:f81ee6c2c6ff31a8d42dd85cb87de1f6855ffdf5fa8e66f8e439658d5537a7ef` | Cached locally on VPS |
| **Reverse Proxy (`ai-trader-caddy`)** | `caddy:2.8-alpine` | `sha256:af32e97399febea808609119bb21544d0265c58a02836576e32a2d082c262c17` | `running`, ports `80/443`, blocks `/metrics` & `/ready` (`403`) |
| **Engine (`ai-trader-engine`)** | `1d8d547` | `ghcr.io/cvscharan/ai-trader-engine@sha256:52fec4c58a3cf511fc7b63cb03daba6c6980b86b3044115b0a700fd1889b5166` | `running`, `127.0.0.1:3001`, `{"ready":true,"leader":true,"hostId":"engine-1"}` |
| **Primary DB (Neon Singapore)** | `PostgreSQL 18` | Project `aged-lab-59772570` (`aws-ap-southeast-1`, `free_v3`) | `34` tables, `327` constraints, `87` indexes, bit-for-bit `md5` verified |
| **Cold Recovery DB (Neon Ohio)** | `PostgreSQL 18.7` | Project `square-term-39311899` (`aws-us-east-2`) | Retained untouched + VPS backup `ohio_pre_sg_cutover.dump` |
| **Render API (Legacy)** | Suspended | `https://ai-trader-api-jpl9.onrender.com` | `HTTP/2 503` (`x-render-routing: suspend`) — **UNAVAILABLE** |

---

## 2. Qualification & Performance Highlights
- **Pre-Release-A 25h Soak (`S29-F`):** `1,506/1,506` uninterrupted samples (`p95=293.0 ms` health, `0` restarts, `0` OOMs) → [s29f_24h_pre_release_a.jsonl](./audits/s29-f/s29f_24h_pre_release_a.jsonl).
- **Post-Release-C 60m Singapore Soak:** `69/69` uninterrupted samples (`p95=116.6 ms` health, `RAM headroom min 31.4%`, `0` restarts/OOMs) → [s29f_post_release_c_60m.jsonl](./audits/s29-f/s29f_post_release_c_60m.jsonl).
- **Post-Release-B Production Benchmark (`200` req/endpoint on VPS):**
  - `/api/market/sessions`: `200/200`, `p50=2.3 ms`, **`p95=7.0 ms`**
  - `/api/strategies`: `200/200`, `p50=100.9 ms`, **`p95=201.6 ms`**
  - `/api/trades/recent`: `200/200`, `p50=101.3 ms`, **`p95=130.0 ms`**
  - `/api/auth/get-session`: `157/200` (`43` rate-limited `429` after 600+ req burst, `0` 5xx), `p50=206.0 ms`, **`p95=234.0 ms`**
- **Playwright E2E (`https://ai-trader.charan-cvs.dev`):** `46` API requests, `0` `onrender.com`, `0` failed requests, `0` page errors, WebSocket `OPEN`/`SENT`/`RECV` verified.

---

## 3. Open Gates for Sprint 29 Closure (`9/11` Complete)
1. **Post-Release-B 24-Hour Soak:** `ai-trader-monitor.service` running autonomously on VPS; export after 24h on Release B + Singapore.
2. **Five Exchange Paper-Trading Sessions (`0/5`):** Awaits 5 live market sessions (`09:15–15:30 IST`).
3. **Issue #51 Closure:** Triage remaining `6` dev-only advisories (`cross-spawn`, `minimatch`, `esbuild`) and plan future engine `zod` alignment if needed.
