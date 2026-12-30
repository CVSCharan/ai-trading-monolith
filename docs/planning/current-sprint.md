# Current Sprint Register (Sprint 29 / Sprint 30)

**Last Updated:** 2026-12-31 (IST)
**Active Baseline:** `main` @ `3fc8df6` (post-Release B / PR #55)
**Status Vocabulary:** `BACKLOG` | `READY` | `IN_PROGRESS` | `BLOCKED` | `IN_REVIEW` | `VERIFIED` | `DONE`

---

## Active Sprint 29 — Option B Infrastructure & Market Qualification

| ID | Task | Owner | Status | Dependencies | Evidence / GitHub Ref |
|---|---|---|---|---|---|
| S29-A | Hostinger DNS (`ai-trader-api.charan-cvs.dev` -> `129.225.122.202`) & OCI TCP 80/443 ingress | Owner | `DONE` | — | Verified HTTPS live on Oracle VPS |
| S29-B | Deploy immutable API (`apps/api`) + Caddy (`caddy:2.8-alpine@sha256:af32e973...`) alongside existing engine (`1d8d547`) | Eng | `DONE` | S29-A | Running on Oracle VPS (`Restarts=0`, `OOM=false`) |
| S29-C | Pin Caddy digest & verify rollback image (`sha256:f81ee6c2c...`) | Eng | `DONE` | S29-B | PR #48 (`93df24c`) |
| S29-D | VPS runtime qualification & Vercel production cutover (`dpl_8jPQbza1wbdDcngmdmRw9WXc6L33`) | Eng | `DONE` | S29-C | `https://ai-trader.charan-cvs.dev` active |
| S29-E | Post-cutover security hardening, CSRF verification & evidence preservation | Eng | `DONE` | S29-D | PR #49 (`fa64adf`) |
| S29-F | Extended 24h & post-Release-C 60m monitoring (`s29f_24h_pre_release_a.jsonl`, `s29f_post_release_c_60m.jsonl`) | Eng | `VERIFIED` | S29-E | `1,506/1,506` pre-Release-A; `69/69` post-Release-C (`p95=116.6 ms`) |
| S29-G | Five consecutive IST market-session paper/shadow qualifications (`0/5` completed) | Owner + Eng | `IN_PROGRESS` | S29-F | Pending live market-hours observation (`09:15–15:30 IST`) |

---

## Active Sprint 30 — Performance, Singapore DB Cutover & Governance

| ID | Task | Owner | Status | Dependencies | Evidence / GitHub Ref |
|---|---|---|---|---|---|
| S30-01 | Diagnose cross-region DB latency bottleneck (Oracle Hyderabad -> Neon Ohio `p95=233.41 ms`) | Eng | `DONE` | S29-F | Measured baseline in [docs/progress/sprints/sprint-30.md](../progress/sprints/sprint-30.md) |
| S30-02 | Release A security remediation deployment (`sha256:f81ee6c2c...`) | Eng | `DONE` | — | PR #54 (`35c31fc`), retained as VPS rollback target |
| S30-03 | Release C Singapore DB provisioning & cutover (`aged-lab-59772570`, `aws-ap-southeast-1`, PG 18) | Eng | `DONE` | S30-01 | `34` tables, `327` constraints, `87` indexes, `2` triggers, `md5` verified; `SELECT 1 p95=49.09 ms` |
| S30-04 | Release B API optimization deployment (`sha256:999b93824...`, PR #50) | Eng | `DONE` | S30-03 | Merged `1324462`; 200-req benchmark `p95 <= 234 ms` |
| S30-05 | Documentation governance, context retrieval & CI validation (`scripts/validate-docs.ts`) | Eng | `IN_REVIEW` | — | Branch `feat/docs-governance` |
| S30-06 | Issue #51 residual dev dependency advisories triage (6 dev advisories) | Eng | `READY` | — | Isolated dev-only impact; schedule patch PR |
| S30-07 | Auth session `429` rate-limit tuning & CSP report-only -> enforce evaluation | Eng | `BACKLOG` | S30-04 | `/api/auth/get-session` saw `43 x 429` in 200-req burst test |
| S30-08 | UX simplification Phases C+D (`DashboardPage`, `DeskPage`, tabbed `SettingsPage`) | Eng | `READY` | — | Carry-over from Sprint 21 |
