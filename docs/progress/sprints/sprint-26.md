# Sprint 26 — Operational Observability, Broker Contracts, Disaster Recovery & Paper Harness

> **Branch:** `feat/sprint-26-reliability-and-contracts` → **PR #39** (unmerged; held at protected release review gate)
> **Baseline `main`:** `edc8bc8d463a4d2a5007789517c2bf754d9d0e60`
> **Safety Restrictions:** `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false` in prod; NO live orders, NO prod DB migrations, NO prod deployment, NO paid infra changes.

## Workstreams & Task Register

| Task ID | Workstream | Objective | Files / Evidence | Status |
|---|---|---|---|---|
| **S26-A1** | S26-A (Observability) | Structured `/ready` (`evaluateEngineReadiness`), bounded-cardinality `/metrics` (`EngineMetricsRegistry`), rate-limited/deduped `AlertDeduplicator` + recovery notifications | `apps/engine/src/services/observability.ts`, `apps/engine/src/index.ts`, `apps/engine/test/s2-5-observability.test.ts` (3/3 pass) | `CI_VERIFIED` (pending PR #39) |
| **S26-B1** | S26-B (Broker Contracts) | Mocked HTTP-boundary contract tests for `GrowwClient` and `UpstoxClient` (auth expiry, concurrent TOTP refresh, 429/401/502, timeouts, read-only token isolation, simulated adapter isolation) | `apps/engine/test/s2-6-broker-contracts.test.ts` (5/5 pass, 19 assertions) | `CI_VERIFIED` (pending PR #39) |
| **S26-C1** | S26-C (Disaster Recovery) | Multi-table pre-S2.1 → S2.1+ additive upgrade (`R26-04`: 9 tables preserved) + `pg_dump`/`pg_restore` drill (`RESTORE_MS=165`, `TRADING_HALT` & `92480.00` balance preserved) | `apps/api/drizzle/0000_kind_natasha_romanoff.sql`, `s2_1_additive_upgrade.sql` | `VERIFIED` (isolated Postgres) |
| **S26-D1** | S26-D (Runtime Safety) | `USE_DURABLE_ORDER_INTENTS=false` & `ENABLE_LIVE_TRADING=false` isolated process proof (`R26-03`), missing-secret fail-closed proof, OS process termination & restart `emergencyStop` proof (`R26-05`) | `apps/engine/test/s2-6-runtime-safety.integration.test.ts` (3/3 pass) | `CI_VERIFIED` (pending PR #39) |
| **S26-E1** | S26-E (Paper Harness) | Deterministic `PaperShadowHarness` (stale tick rejection, exposure guard, atomic fill ledger, clean reconciliation) + multi-day validation protocol | `apps/engine/src/services/paper-shadow-harness.ts`, `apps/engine/test/s2-6-paper-harness.integration.test.ts` (1/1 pass) | `CI_VERIFIED` (pending PR #39) |
| **S26-F1** | S26-F (Infra, ECC & Release) | Read-only Render investigation (`R26-02`), VPS provenance (`R26-01`, `R26-07`), ECC audit (`88e768f`), consolidated CI + Postgres integration + Sprint 26 release report | `.github/workflows/ci.yml`, `docs/progress/current-status.md` | `IN_REVIEW` |

## Multi-Day Paper/Shadow Validation Protocol (Pre-Live Gate — Locked)
- **Coverage:** Minimum 5 consecutive NSE trading sessions (`09:15–15:30 IST`) in Paper-only mode (`ENABLE_LIVE_TRADING=false`).
- **Daily Checks:** End-of-day `ReconciliationCoordinator.reconcileIntentsAndPositions`, zero unresolved `QUARANTINED` intents, zero unexpected exposure, zero duplicate `clientOrderId` submissions, `Decimal` ledger drift = `0.00`.
- **Stop Conditions:** Any `TRADING_HALT`, unhandled exception, DB connection loss > 30s, or broker auth failure triggers immediate halt and incident review before resuming observation.
