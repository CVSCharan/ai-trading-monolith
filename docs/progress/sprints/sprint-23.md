# Sprint 23 — Residual Security Remediation (S1.3/S1.4) & Trading Integrity Architecture (S2.0)

**Sprint Dates**: 2026-12-25 → In Progress  
**Status**: 🟡 S1.3E PR #33 Open · S2.0 Specs Complete · Awaiting S2.0 & S1.3 Review  
**Baseline**: `main` @ `5604f8d` (`PR #32` + `PR #31` merged) · `ENABLE_LIVE_TRADING=false`

---

## S1.3 Residual Dependency Disposition Register (`12 → 11` via PR #33)

| ID | Package | Installed | Vulnerable Range | Severity | Scope & Reachability | Action / Owner / Target |
|---|---|---|---|---|---|---|
| `GHSA-w5hq-g745-h8pq` | `uuid` (via `node-cron@3.0.3`) | `8.3.2` | `<11.1.1` | Moderate | Runtime (`engine` scheduler); `v3/v5/v6` buffer bounds | **Remediated in PR #33 (`feat/ecc-s1-3e-node-cron`):** `node-cron@^4.6.2` eliminates `uuid` advisory (`2e6cda3`) |
| `GHSA-mrhx-c7xc-m3w5` | `zod` | `3.25.76` | `<4.6.6` | High | Runtime (`api`, `engine`, `web`, `shared`, `strategy-core`); oversized collection DoS | **S1.3B (P1):** Controlled v3→v4 migration across 10 `src/` files; Owner: Release Lead; Target: Sprint 23 |
| `GHSA-x8j4-g9rr-8j87`, `GHSA-wrjc-x8rr-h8h6`, `GHSA-337j-9hxr-rhxg`, `GHSA-7m2v-44vx-v55w` | `react-router` / `-dom` | `6.30.6` | `<7.18.3` | 1 High, 3 Mod | Runtime SPA (`web` client-side; SSR hydration advisory N/A); ReDoS on trailing-slash match | **S1.3C (P1):** Controlled v6→v7 migration + Playwright E2E; Owner: Release Lead; Target: Sprint 23 |
| `GHSA-ghv9-86vm-4v8m`, `GHSA-m6qr-m48x-3xhh`, `GHSA-w3gc-668g-rf8f` | `cross-spawn` (via `eslint`) | `7.0.6` | `<7.1.1` | 1 Crit, 2 High | Dev/CI only (`eslint`); **Windows-only** batch/cmd injection (CI/prod run on Linux/macOS) | **S1.3D (P1):** Upgrade `eslint@^9` + `@typescript-eslint@^8`; Target: Sprint 23 |
| `GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4` | `minimatch` (via `eslint` / `@typescript-eslint`) | `9.0.9` | `<=11.0.7` | 2 Mod | Dev/CI lint glob matching only | **S1.3D (P2):** Resolved alongside ESLint 9 chain; Target: Sprint 23 |
| `GHSA-67mh-4wv8-2f99` | `esbuild` (via `drizzle-kit` / `vite`) | `0.18.20` | `<=0.24.2` | 1 Mod | Dev server only (`0.18.20` nested in legacy tooling; prod uses `tsc`/`vite build`) | **S1.3F (P2):** Prune legacy nested `esbuild` via tooling update; Target: Sprint 24 |

---

## Workstreams & Deliverables

- **S1.3A (`ci.yml`):** Tightened `Dependency Audit Baseline` to fail on any **new advisory ID** (removed remediated `drizzle-orm` & `vite`, pinned exact 12 baseline IDs).
- **S1.3E (`PR #33`):** Upgraded `node-cron` to `^4.6.2` (`2e6cda3`), reducing `bun audit` advisories from **12 → 11**.
- **S1.4 (CSP Readiness):** Documented 7-day observation plan and surface checklist in [`phase-s2-trading-integrity-specs.md`](../../architecture/phase-s2-trading-integrity-specs.md#appendix-b--s14-csp-enforcement-readiness-checklist).
- **S2.0 (Architecture Freeze):** Completed S2.0A–G code-verified execution audit, `order_intents` DDL contract, state machine, decimal precision policy, freshness/risk separation, reconciliation, and 18-case simulator fault-injection matrix.
