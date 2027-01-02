# Current Sprint Register (Sprint 29 / Sprint 30)

**Last Updated:** 2027-01-02 06:30 IST
**Repository `main`:** `cfe7594` (PR #59 merged)
**Deployed Release Manifest:** [docs/releases.json](../releases.json) (API `1324462`, Engine `1d8d547`, Rollback `35c31fc`) — deployed values unchanged
**Status Vocabulary:** `BACKLOG` | `READY` | `IN_PROGRESS` | `BLOCKED` | `IN_REVIEW` | `VERIFIED` | `DONE`

---

## Active Sprint 29 — Option B Infrastructure & Market Qualification (`OPEN`)

| ID | Task | Owner | Status | Dependencies | Evidence / GitHub Ref |
|---|---|---|---|---|---|
| S29-A | Hostinger DNS (`ai-trader-api.charan-cvs.dev` -> `129.225.122.202`) & OCI TCP 80/443 ingress | Owner | `DONE` | — | Verified HTTPS live on Oracle VPS (`2026-12-31 IST`) |
| S29-B | Deploy immutable API (`apps/api`) + Caddy (`caddy:2.8-alpine@sha256:af32e973...`) alongside existing engine (`1d8d547`) | Eng | `DONE` | S29-A | Running on Oracle VPS (`Restarts=0`, `OOM=false`) |
| S29-C | Pin Caddy digest & verify rollback image (`sha256:f81ee6c2c...`) | Eng | `DONE` | S29-B | PR #48 (`93df24c`) |
| S29-D | VPS runtime qualification & Vercel production cutover (`dpl_8jPQbza1wbdDcngmdmRw9WXc6L33`) | Eng | `DONE` | S29-C | `https://ai-trader.charan-cvs.dev` `HTTP 200` |
| S29-E | Post-cutover security hardening, CSRF verification & evidence preservation | Eng | `DONE` | S29-D | PR #49 (`fa64adf`) |
| S29-F | Extended 24h pre-Release-A (`1,506/1,506`), 60m post-Release-C (`69/69`), and post-Release-B 24h soak | Eng | `IN_PROGRESS` | S29-E | Pre-Release-A & post-Release-C verified; post-Release-B `116` samples exported [s29f_post_release_b_soak.jsonl](../audits/s29-f/s29f_post_release_b_soak.jsonl) (`~2h`, `0` non-200, `p95=115.2 ms`); 24h completes `2026-12-31T21:13 UTC` |
| S29-G | Five consecutive IST market-session paper/shadow qualifications (`0/5` completed) | Owner + Eng | `IN_PROGRESS` | S29-F | Pending live market-hours observation (`09:15–15:30 IST`) |

---

## Active Sprint 30 — Performance, Singapore DB Cutover & Governance (`OPEN`)

| ID | Task | Owner | Status | Dependencies | Evidence / GitHub Ref |
|---|---|---|---|---|---|
| S30-01 | Diagnose cross-region DB latency bottleneck (Oracle Hyderabad -> Neon Ohio `p95=233.41 ms`) | Eng | `DONE` | S29-F | Measured baseline in [docs/progress/sprints/sprint-30.md](../progress/sprints/sprint-30.md) |
| S30-02 | Release A security remediation deployment (`sha256:f81ee6c2c...`) | Eng | `DONE` | — | PR #54 (`35c31fc`), retained as VPS app rollback target |
| S30-03 | Release C Singapore DB provisioning & cutover (`aged-lab-59772570`, `Groww-AI-Trading-SG-Rehearsal`, PG 18) | Eng | `DONE` | S30-01 | `34` tables, `327` constraints, `87` indexes, `2` triggers, `md5` verified; `SELECT 1 p95=49.09 ms` |
| S30-04 | Release B API optimization deployment (`sha256:999b93824...`, PR #50) | Eng | `DONE` | S30-03 | Merged `1324462`; 200-req benchmark `p95 <= 234 ms` |
| S30-05 | Documentation governance, context retrieval & hardened CI validator (`scripts/validate-docs.ts` + tests) | Eng | `DONE` | — | PR #56 (`bcbbf5d`) + validator regression suite |
| S30-06 | Issue #51 security triage (`7` `bun audit` advisories: `cross-spawn`, `minimatch`, `esbuild`, Scalar `@scalar/types/zod@3.25.76`) | Eng | `IN_PROGRESS` | — | Advisory-by-advisory assessment at [docs/audits/issue-51-assessment.md](../audits/issue-51-assessment.md); overrides + `/api-docs` restriction remediation pending |
| S30-07 | Auth reliability retest & deliberate rate-limit verification (`300 req/min` `api-global`) + CSP enforce review | Eng | `IN_PROGRESS` | S30-04 | 200-req paced benchmark: `176/200` `200` (`88.0%`), `24 x 429` (`0` 5xx), `p50=120.8 ms`, `p95=385.4 ms`, `p99=516.5 ms`, `max=701.2 ms` |
| S30-08 | UX simplification Phases C+D (`DashboardPage`, `DeskPage`, tabbed `SettingsPage`) | Eng | `DONE` | — | Implemented in Sprint 21 (S21-001/002): `InfoTip`, `PageGuide`, `SettingsRail`, 4-tab `SettingsPage`; isolated deferral to next UI PR |
| S30-09 | CI runtime qualification & release automation (capability audit → workflow → runtime evidence) | Eng | `IN_PROGRESS` | S30-06 | PR #60 (`docs/s30-09-ci-qualification`, from `cfe7594`); capability audit at [docs/audits/s30-09/README.md](../audits/s30-09/README.md); `.github/workflows/container-qualify.yml` + extended `scripts/smoke-test.ts` with P0 review fixes |
| S30-09.01 | Workflow capability audit — evidence matrix (existing capabilities vs qualification gates) | Eng | `DONE` | S30-06 | Matrix + source-grounded endpoint/auth/isolation facts at [docs/audits/s30-09/README.md](../audits/s30-09/README.md) (source references at `apps/api/src/index.ts:92,119`, `ws-manager.ts:141-169`, `leader-lock.ts:44-59`, `config.ts:51`) |
| S30-09.02 | Container qualification workflow proposal + smoke-test extension | Eng | `IN_PROGRESS` | S30-09 | PR #60 — `.github/workflows/container-qualify.yml` (non-silent Trivy policy, full `.bun` dep inventory, isolated CI Postgres schema+seed, leader-lock contention log assert, opt-in `publish_candidate` GHCR push) + extended `scripts/smoke-test.ts`; awaiting protected merge & execution |
| S30-09.03 | Run isolated container smoke + capture runtime evidence | Eng | `BACKLOG` | S30-09.02 | Pending PR #60 merge and `container-qualify.yml` run results (digests, dep inventory, Trivy scan, resource vs 384m/320m caps); production deployment remains `HOLD` |
