# Sprint 23 — Residual Security Remediation (S1.3/S1.4), S1.2R & S2.0R Architecture

**Sprint Dates**: 2026-12-25 → 2026-12-28  
**Status**: 🟡 PR #33 Merged (`1d8d547`) · PR #34 Ready for Merge · S2.0R Awaiting Final Freeze  
**Merged `main` Baseline**: `1d8d547` (`PR #32` + `PR #31` + `PR #33`) · `ENABLE_LIVE_TRADING=false`

---

## Release Evidence & Parity Distinctions

- **Merged `main` (`1d8d547`):** Includes S1/S1.1B (`PR #32`), S1.2 (`PR #31`: `drizzle-orm`, `drizzle-kit`, `vite`), and **S1.3E (`PR #33`: `node-cron@^4.6.2`)**, reducing `main` `bun audit` advisories from **12 → 11**.
- **Engine Artifacts vs. Running VPS (`S1.2R`):** GHCR `Publish Engine Image` (`51790011067`) pushed `@sha256:a77b449d...` (`5604f8d`), while running VPS `ai-trader-engine` is still `@sha256:b57de0e4...` (created `2026-12-21`). Replacement is deferred to explicit S1.2R deployment approval.
- **Verification Scope:** Local seeded Postgres + Vite Playwright runs are `INTEGRATION_VERIFIED` / `LOCAL_FULL_STACK_VERIFIED` (not hosted `STAGING_VERIFIED`, as Vercel PR previews target the production Render API).

---

## S1.3 Residual Dependency Disposition Register (`11` Remaining on `main` `1d8d547`)

| ID | Package | Installed | Vulnerable Range | Severity | Scope & Reachability | Action / Owner / Target |
|---|---|---|---|---|---|---|
| `1119441` (`GHSA-w5hq-g745-h8pq`) | `uuid` (via `node-cron@3.0.3`) | **Removed** | `<11.1.1` | Moderate | Runtime (`engine` scheduler) | **MERGED in PR #33 (`1d8d547`)** via `node-cron@^4.6.2`; removed from CI allowlist |
| `1243066` (`GHSA-mrhx-c7xc-m3w5`) | `zod` | `3.25.76` | `<4.6.6` | High | Runtime (`api`, `engine`, `web`, `shared`, `strategy-core`) | **S1.3B (P1):** Controlled v3→v4 migration across 10 `src/` files · Expiry: `2027-02-01` |
| `1251043`, `1124268`, `1124272`, `1251023` | `react-router` / `-dom` | `6.30.6` | `<7.18.3` | 1 High, 3 Mod | Runtime SPA (`web` client-side; SSR advisory N/A) | **S1.3C (P1):** Controlled v6→v7 migration + Playwright E2E · Expiry: `2027-02-01` |
| `1250823`, `1251546`, `1251581` | `cross-spawn` (via `eslint`) | `7.0.6` | `<7.1.1` | 1 Crit, 2 High | Dev/CI only (`eslint`); **Windows-only** | **S1.3D (P1):** Upgrade `eslint@^9` + `@typescript-eslint@^8` · Expiry: `2027-02-01` |
| `1244623`, `1251034` | `minimatch` (via `eslint` / `@typescript-eslint`) | `9.0.9` | `<=11.0.7` | 2 Mod | Dev/CI lint globbing only | **S1.3D (P2):** Resolved alongside ESLint 9 chain · Expiry: `2027-02-01` |
| `1102341` (`GHSA-67mh-4wv8-2f99`) | `esbuild` (via legacy tooling) | `0.18.20` | `<=0.24.2` | 1 Mod | Dev server only | **S1.3F (P2):** Prune legacy nested `esbuild` · Expiry: `2027-03-01` |

---

## Workstreams & Status

- **S1.2R:** Engine parity gap documented + controlled pinned-digest replacement/rollback added to [`vps-runbook.md`](../../deployment/vps-runbook.md).
- **S1.3E (`PR #33` → `1d8d547`):** `node-cron@^4.6.2` merged with duplicate-start, `destroy()` lifecycle, and async error regression tests.
- **S1.3A (`PR #34`):** CI `Dependency Audit Baseline` scoped by `id + pkg + owner + expiry` with `1119441` (`uuid`) removed so reintroduction fails CI.
- **S1.4 (CSP Readiness):** Report-Only collector active; 7-day log-persistence observation pending.
- **S2.0R (Conditionally Reviewed — Awaiting Final Contract Freeze):** Updated [`phase-s2-trading-integrity-specs.md`](../../architecture/phase-s2-trading-integrity-specs.md) with 10 order IDs, `request_fingerprint`, `UNIQUE (user_id, trading_account_id, execution_mode, idempotency_key)`, non-TX broker HTTP rule, instrument-specific tick/lot, configurable freshness + risk-reducing policy, multi-trigger reconciliation, 28-scenario fault-injection matrix, and S2.1/S2.2 Sprint 24 slices.
