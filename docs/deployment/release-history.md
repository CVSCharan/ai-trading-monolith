# Release History

**Last Updated:** 2026-12-31 03:08 IST

| Release | Date (IST) | Commit / PR | Artifact / Digest | Outcome & Notes |
|---|---|---|---|---|
| **Baseline / S1 Security** | 2026-12 | `5604f8d` (PR #31, #32) | — | CORS allowlist, RBAC, CSP headers, 8 required CI checks enforced. |
| **S2 Durable Intents & Integrity** | 2026-12 | `edc8bc8` (PR #35–#38) | — | Durable order intents, execution state machine, continuous reconciliation (`ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false`). |
| **Option B VPS Cutover** | 2026-12 | `93df24c` (PR #48), `fa64adf` (PR #49) | Caddy `caddy:2.8-alpine@sha256:af32e97399febea808609119bb21544d0265c58a02836576e32a2d082c262c17` | Migrated API from suspended Render (`503`) to Oracle VPS + Caddy HTTPS. |
| **Release A (Security Remediation)** | 2026-12 | `35c31fc` (PR #54) | `ghcr.io/cvscharan/ai-trader-api@sha256:f81ee6c2c6ff31a8d42dd85cb87de1f6855ffdf5fa8e66f8e439658d5537a7ef` | Deployed to Oracle VPS; retained on VPS as immediate application rollback candidate. |
| **Release C (Singapore DB Cutover)** | 2026-12 | — | Neon SG `aged-lab-59772570` (`Groww-AI-Trading-SG-Rehearsal`, PG 18) | Migrated from Ohio (`square-term-39311899`, `p95=233.41 ms`) to Singapore (`p95=49.09 ms`). `34` tables, `327` constraints, `87` indexes, `2` triggers, `md5` verified. |
| **Release B (API Performance)** | 2026-12 | `1324462` (PR #50) | `ghcr.io/cvscharan/ai-trader-api@sha256:999b9382413e87a38b98a77e54985ae7504e23cbbf78f5b79198faaabceeee8d` | Active production API on Oracle VPS alongside engine `1d8d547`; 200-req benchmark `p95 <= 234 ms`. |
| **PR #55 (Post-Release-C Evidence)** | 2026-12 | `3fc8df6` (PR #55) | — | Merged with `10/10` CI checks; `69/69` post-Release-C monitoring (`p95=116.6 ms`). |
| **PR #56 (Documentation Governance)** | 2026-12-31 | `bcbbf5d` (PR #56) | — | Merged `10/10` CI checks; established `AGENTS.md`, canonical `docs/*`, and `scripts/validate-docs.ts`. |
