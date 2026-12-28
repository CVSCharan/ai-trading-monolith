# Sprint 25 — Trading Integrity S2.3 & S2.4 (Pending Protected Release Review)

> **Status:** `CI_VERIFIED` (branch PRs open; **HOLD** on merge/prod activation; `ENABLE_LIVE_TRADING=false`)
> **Base `main`:** `7c899a2` (PR #35 `54fad09` + PR #36 `7c899a2` merged)

## Delivered in Sprint 25
1. **S2.3 — Continuous Reconciliation & Emergency Stop** (`feat/sprint-25-s2-3-reconciliation` → PR #37)
   - `ReconciliationCoordinator` (`apps/engine/src/services/reconciliation-coordinator.ts`):
     - Reconciles non-terminal `order_intents` (`SUBMITTING`, `AMBIGUOUS`, `QUARANTINED`, `ACCEPTED`, `PARTIAL_FILL`, `CANCEL_REQUESTED`) against broker order book.
     - Compares local open positions (`paper_positions` / `live_positions`) against broker positions (`MISSING_LOCAL_POSITION`, `MISSING_BROKER_POSITION`, `QUANTITY_MISMATCH`, `SIDE_MISMATCH`).
     - Persists trading halt in `reconciliation_state` + `audit_logs` (`TRADING_HALTED_RECONCILIATION`) and blocks new `DurableExecutionCoordinator.submitOrder` calls via `TradingHaltedError`.
     - Provides `acknowledgeAndClearHalt` and `emergencyStop` (cancels open broker orders, cancels open intents, disables active strategies, persists halt, writes `EMERGENCY_STOP_EXECUTED` audit log).
2. **S2.4 — Atomic Financial Integrity & Market Data Freshness** (`feat/sprint-25-s2-4-financial-integrity` → PR #38)
   - `FinancialIntegrityService` + guards (`apps/engine/src/services/financial-integrity.ts`):
     - `Decimal` (`decimal.js`) exact arithmetic for weighted average entry price, realized P&L, notional, and cash ledger updates.
     - `validateMarketDataTick` rejects stale, non-positive, `NaN`/`Infinity`, or crossed quotes.
     - `validateExposureLimits` enforces `maxSingleOrderNotional`, `maxOpenPositions`, `maxTotalExposure`, and available cash.
     - `recordPaperFillAtomically` updates `order_intents`, `paper_portfolios`, `paper_positions`, and `audit_logs` in one atomic Postgres transaction (verified full rollback on post-ledger failure injection).
