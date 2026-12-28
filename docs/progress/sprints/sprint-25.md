# Sprint 25 — Trading Integrity S2.3 & S2.4 (Code Release Accepted)

> **Status:** `ACCEPTED (Code Release)` | **Production Activation:** `LOCKED` | **Live Trading:** `NO-GO`
> **Merged `main`:** `edc8bc8d463a4d2a5007789517c2bf754d9d0e60` (Main CI `52250824829` + GHCR `52250824871` passed)
> **PRs:** PR #37 (`3a505a6`, 10/10 CI) + PR #38 (`edc8bc8`, 10/10 CI)

## Delivered & Accepted in Sprint 25
1. **S2.3 — Continuous Reconciliation & Emergency Stop** (`PR #37` → `3a505a6`)
   - `ReconciliationCoordinator` (`apps/engine/src/services/reconciliation-coordinator.ts`)
   - `BackendWakeGate` JSON/schema health validation (`R25-01`) + `LONG`/`SHORT` normalization + failed-cancel `CANCEL_REQUESTED` handling + restart persistence (`R25-04`).
2. **S2.4 — Atomic Financial Integrity & Market Data Freshness** (`PR #38` → `edc8bc8`)
   - `FinancialIntegrityService` (`apps/engine/src/services/financial-integrity.ts`) with `decimal.js` arithmetic, atomic `order_intents` + `paper_portfolios` + `paper_positions` + `audit_logs` TX, rollback proof, market data freshness/crossed-quote guards, and partial-fill + stale-version replay rejection (`R25-05`).
3. **Verification Baseline:** `208` unit/component + `31/31` Postgres integration (128 assertions, 0 skips) + `14/14` Authenticated Playwright E2E = **253 passing tests**, `7/7` typecheck, `5/5` lint, `5/5` build.

## Residual Findings Carried to Sprint 26 (`R26-01` – `R26-08`)
- **R26-01 (P0):** VPS engine is running `1d8d547`, not latest `main` (`edc8bc8`). Do not describe Sprint 25 as deployed.
- **R26-02 (P0):** Render API (`ai-trader-api-jpl9.onrender.com`) suspension / Cloudflare challenge unresolved.
- **R26-03 (P0):** Runtime verification of `USE_DURABLE_ORDER_INTENTS=false` needs explicit runtime proof.
- **R26-04 (P0):** Migration preservation evidence must cover representative accounts, orders, positions, fills, portfolios, financial records, audit logs, and reconciliation state (beyond `user` rows).
- **R26-05 (P0):** Emergency-stop persistence across actual OS process termination & restart (`Bun.spawnSync`) needed.
- **R26-06 (P0):** Groww & Upstox broker contracts and fill ledger remain unverified at mocked HTTP boundary.
- **R26-07 (P1):** Complete container manifest, platform digest, and config digest chain + deployment/rollback plan.
- **R26-08 (P1):** Canonical documentation, sprint traceability, and runbook completeness.
