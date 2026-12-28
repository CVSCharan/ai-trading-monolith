# Sprint 24 — Engine Release Reconciliation (S1.2R) & Durable Trading Execution (S2.1 + S2.2)

**Sprint Dates**: 2026-12-28  
**Status**: 🟡 S1.2R Production Verified · S2.1 & S2.2 PRs Open & CI Verified (Pending Protected Merge Approval)  
**Baseline**: `main` @ `11f2afa` · `ENABLE_LIVE_TRADING=false` · `USE_DURABLE_ORDER_INTENTS=false`

---

## S1.2R — Engine Deployment Reconciliation (`PRODUCTION_VERIFIED`)

- **Before:** `ai-trader-engine` running `@sha256:b57de0e4...` (created `2026-12-21`). Retained as `ai-trader-engine:rollback-b57de0e4`.
- **Artifact Provenance:** `Publish Engine Image` (`52215001081`) pushed `ghcr.io/cvscharan/ai-trader-engine:1d8d5479795a244c9f31648ee20af73d5814e0b5@sha256:52fec4c58a3cf511fc7b63cb03daba6c6980b86b3044115b0a700fd1889b5166`; `1d8d547..11f2afa` diff contains only `.github/workflows/ci.yml` and `docs/*` (source-equivalent).
- **After:** `ai-trader-engine` recreated with pinned digest `@sha256:52fec4c58a3cf511fc7b63cb03daba6c6980b86b3044115b0a700fd1889b5166`, `ENABLE_LIVE_TRADING=false`, `/ready` = `{"ready":true,"leader":true,"hostId":"engine-1"}`, `LEADER LOCK ACQUIRED` (`0x41495552`), `TradingScheduler started` (`scheduledTasks: 31`, `marketAlertTasks: 28`), `Startup reconciliation complete`.

---

## S2.1 & S2.2 Implementation Summary

- **S2.1 (`feat/sprint-24-s2-1-order-intents`):** Added `order_intents` and `order_submission_attempts` tables (`apps/api/src/db/schema.ts`), `USE_DURABLE_ORDER_INTENTS=false` flag (`apps/engine/src/config.ts`), `OrderIntentService` (`apps/engine/src/services/order-intent-service.ts`) with canonical SHA-256 `request_fingerprint` (`409` on mismatch), atomic lease claiming, `fencing_epoch` + `state_version` optimistic locking, and Postgres integration tests.
- **S2.2 (`feat/sprint-24-s2-2-state-machine`, stacked on S2.1):** Added `order-state-machine.ts` (typed transitions, monotonic `filledQuantity`, late authoritative fill preservation), `SimulatedBrokerAdapter` (`simulated-broker.ts`), `DurableExecutionCoordinator` (`decimal.js` instrument-specific tick/lot validation, non-TX broker HTTP, `AMBIGUOUS` orderBook reconciliation & quarantine), CI Postgres + advisory expiry enforcement (`.github/workflows/ci.yml`), and unit/integration fault-injection tests.

---

## Fault-Injection Acceptance Matrix Status

- **Executed & Verified in S2.1/S2.2 (`INTEGRATION_VERIFIED` / `UNIT_VERIFIED`):** Concurrent duplicate requests; `idempotencyKey` + mismatched payload (`409`); DB persistence before submission; concurrent lease claim; timeout before/after acceptance (`AMBIGUOUS`); eventual-consistency delay quarantine; immediate fill + retry deduplication; partial fills; duplicate/out-of-order events; late fills after cancellation; invalid state transitions; broker unavailability & rejection; stale `fencingEpoch` rejection; `decimal.js` instrument-specific tick/lot validation; `USE_DURABLE_ORDER_INTENTS=false` & `ENABLE_LIVE_TRADING=false` gating.
- **Deferred to S2.3–S2.5:** Continuous 60s/WS-reconnect reconciliation loop, ledger `db.transaction` P&L/fees rewrite (`S2.4`), live-mode `paper/live` cross-user E2E & AI signal risk-bypass chaos tests (`S2.5`).
