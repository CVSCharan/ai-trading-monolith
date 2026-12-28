# Sprint 22 — ECC Security Hardening (S1/S1.1B), Dependency Remediation (S1.2) & S2 Specs

**Sprint Dates**: 2026-12-25  
**Status**: 🟡 PRs Open & CI Verified (Pending Protected Merge Approval)  
**Theme**: Harden CORS/CSP/webhook/RBAC security perimeter, eliminate high/critical `vite` & `drizzle-orm` advisories, and finalize Phase S2 trading integrity specifications.

---

## Completed Deliverables

### S22-001 — Phase S1 / S1.1B Security Perimeter Hardening (PR #32) ✅
- **Fail-Closed CORS & Better Auth Trust (`cors-policy.ts`, `index.ts`, `auth.ts`):** Eliminated `*.vercel.app` wildcards; enforced exact production origin + team-scoped preview regex.
- **CSP Report-Only + Hardened Collector (`vercel.json`, `index.ts`):** Added `Content-Security-Policy-Report-Only` with `report-uri /api/csp-report` (30 req/min rate limit, 8 KB cap, URI query/fragment sanitization).
- **Atomic Webhook Replay Protection (`webhooks.ts`):** Wrapped `verification` replay key claim and `marketNews` insert inside `db.transaction` with 660s TTL; verified concurrent & multi-instance deliveries against Postgres.
- **Scoped Rate-Limiter & RBAC E2E (`rate-limit-middleware.ts`, `seed.ts`, `authenticated.e2e.ts`, `rbac-and-csp.integration.test.ts`):** Fixed Elysia `{ as: 'scoped' }` rate-limit hook; seeded 1 deterministic open demo paper position; verified **14/14 Playwright E2E** (0 skips) and **11/11 Postgres integration tests**.
- **CI & Secret Scan (`.github/workflows/ci.yml`, `.gitleaks.toml`):** Enforced `bun run test:unit` (excludes `dist/`), Postgres Integration, Authenticated Playwright E2E, `gitleaks/gitleaks-action@v2` (`condition = "AND"`), and Dependency Audit Baseline; removed unused `TURBO_TOKEN`/`TURBO_TEAM` context references.

### S22-002 — Phase S1.2 Targeted Dependency Remediation (PR #31) ✅
- Upgraded `drizzle-orm` (`^0.45.2`), `drizzle-kit` (`^0.31.10`), and `vite` (`^6.4.6`), reducing `bun audit` advisories from **22 → 12**.
- Verified non-destructive `drizzle-kit push` against a pre-upgrade seeded Postgres schema (`2` users, `110` trades, `1` open position preserved) + **14/14 Playwright E2E** + **11/11 Postgres integration**.

### S22-003 — Phase S2 Architecture Specifications (Design Only) ✅
- Documented S2.1–S2.5 (`order_intents`, `AMBIGUOUS` timeout recovery, `decimal.js` + `db.transaction`, data-type freshness gates, startup/continuous reconciliation) and **Appendix C Production Rollback Procedure** in [`docs/architecture/phase-s2-trading-integrity-specs.md`](../../architecture/phase-s2-trading-integrity-specs.md).

---

## Next Gates (Pending Approval)
1. **Merge PR #32 → `main` (`54b2aa2`)** ✅ & **Merge PR #31 → `main` (`5604f8d`)** ✅.
2. **Release Evidence Qualifications:**
   - Local seeded Postgres + Vite Playwright runs are classified as `INTEGRATION_VERIFIED` / `LOCAL_FULL_STACK_VERIFIED` (not hosted `STAGING_VERIFIED`, because no separate Render staging backend exists and Vercel PR previews target the production API).
   - `Publish Engine Image` (`51790011067`) confirms GHCR image build/push only; the running Oracle VPS `ai-trader-engine` container digest (`sha256:b57de0e4...`, created `2026-12-21`) must be explicitly pulled/recreated when deploying engine updates.
   - `POST /api/csp-report` returning HTTP `204` confirms endpoint reachability; log persistence in Render logs must be confirmed during S1.4 observation before CSP enforcement.
3. **Sprint 23:** S1.3 residual dependency remediation, S1.4 CSP telemetry, and S2.0 architecture freeze (`ENABLE_LIVE_TRADING=false` remains enforced).
