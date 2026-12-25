# Phase S2 — Trading Integrity Architecture Specifications & S1 Acceptance Checklists

> **Status:** Architecture Specification Only (No Phase S2 implementation in this gate).  
> **Infra Constraint:** Retain existing Vercel SPA + Render API + Neon PostgreSQL + Static-IP Engine VPS. No Kafka, Redis, microservices, or paid infrastructure.

---

## 1. S2.1 — Market Data Freshness & Integrity

- **Data-type-specific freshness gates (no blanket 5s rule):**
  - **Live ticks (`upstox-ws` / `market-data.ts`):** Configurable `MAX_TICK_AGE_MS` (default `5_000` ms during active session); reject out-of-order ticks (`tick.ts < lastTickTsByInstrument`).
  - **One-minute / resampled candles (`live-bar-aggregator.ts`):** Interval-aware completeness check (`barEnd <= now`, contiguous bar spacing, volume >= 0, `high >= max(open, close) >= min(open, close) >= low`).
  - **Broker quotes (`groww-client` / `upstox-client`):** Execution-time quote age validation before pricing limit buffers.
  - **WebSocket reconnect:** Mark feed `WARMING` on reconnect; require a fresh quote/snapshot before resuming risk-increasing signal evaluation.
  - **Market closed / holidays (`nse-holidays.ts` + `markets.ts`):** Enforce exchange calendar & IST session state (`09:15–15:30 IST` for NSE/BSE).
- **Risk-increasing vs. risk-reducing separation:**
  - Stale data **MUST block** new entries (risk-increasing orders).
  - Stale data **MUST NOT block** cancellations or `emergencyStop` / risk-reducing square-offs (use last-known/circuit-buffered limit or market close per broker rules).

## 2. S2.2 — Monetary Precision & Transactional Ledger

- **Decimal policy:**
  - **Prices & tick sizes:** Exact decimal (`decimal.js` or fixed-scale integer ticks/paise `10^-2` INR; `0.05` tick alignment for NSE F&O).
  - **Quantities:** Integer lot multiples (`lots * lotSize`).
  - **Fees, taxes, margin & PnL:** Exact decimal intermediate arithmetic (`decimal.js`), rounded **only at final ledger/display boundary** (`ROUND_HALF_UP` to 2 decimals for INR ledger entries, 4 decimals for average fill prices).
- **Transactional ledger:**
  - Wrap local fill recording, position state update, and cash/margin balance mutation inside a single `db.transaction(async (tx) => { ... })` with row-level `FOR UPDATE` locking on the user account/position row.
  - External broker HTTP calls happen **outside** the DB transaction, coordinated via durable order intents (S2.3).

## 3. S2.3 — Durable Order Lifecycle & Idempotency

- **Order Intent state machine (Postgres-backed `order_intents` table):**
  - `CREATED` → `SUBMITTING` → (`ACCEPTED` | `PARTIAL_FILL` | `FILLED` | `REJECTED` | `CANCELLED` | `AMBIGUOUS`) → `CLOSED`.
  - Persist `order_intents` row with unique `clientOrderId` / `idempotencyKey` **before** calling `executionBroker.placeOrder`.
- **Timeout & ambiguous submission handling:**
  - On HTTP timeout or 5xx from Groww/Upstox, transition intent to `AMBIGUOUS` (never blindly retry `placeOrder`).
  - `BrokerOrderSyncService` queries `getOrderBook` by `clientOrderId` / `orderTag` to resolve `AMBIGUOUS` → `ACCEPTED`/`FILLED`/`NOT_FOUND` before any retry is permitted.
- **Invalid transition guard:** Enforce an explicit `ALLOWED_TRANSITIONS` map; reject illegal jumps (e.g., `FILLED → PENDING`).

## 4. S2.4 — Centralized Risk Engine

- **Single pre-trade evaluation gate (`evaluatePreTradeRisk`)** executed before any `order_intents` creation:
  - Per-order max notional & max lots.
  - Gross and net symbol/portfolio exposure caps.
  - Daily realized + unrealized loss circuit breaker (`maxDailyLossInr`).
  - Consecutive-loss cooldown & max trades/day (`discipline.ts`).
  - Paper vs. Live isolation (`ENABLE_LIVE_TRADING === 'true'` + `twoFactorVerifiedAt` + mode match).
- **Kill switch priority:** `emergencyStop` (`cancelOrders=true, closePositions=true`) bypasses entry risk gates and stale-data blocks.

## 5. S2.5 — Broker Reconciliation & Failure Recovery

- **Startup reconciliation:** Mandatory when `ENABLE_LIVE_TRADING=true`; compares Postgres `open` positions + `AMBIGUOUS`/`PENDING` intents against broker `getPositions()` and `getOrderBook()`. Halts auto-trading on unresolved drift.
- **Continuous reconciliation:** Periodic drift check + WebSocket fill stream (`BrokerOrderSyncService`).
- **Deterministic restart recovery:** Rehydrate active strategies and open intents from Postgres on engine boot; no reliance on in-memory-only maps for live positions.

---

## Appendix A — Webhook Durability ADR (Phase S1.1)

- **Decision:** Reuse Better Auth's `verification` table (`id = 'wh:<sha256>'`, `identifier = 'webhook:replay'`) **inside the same `db.transaction` as `marketNews` insertion**, with `REPLAY_TTL_MS = 660_000` (> 2 × ±300s signature window).
- **Why:** Eliminates the claim-before-processing message-loss window (a crash/error rolls back the replay claim so sender retry succeeds) with zero schema migration.
- **When to replace:** Introduce a dedicated `webhook_deliveries` inbox table if future webhooks trigger non-transactional side effects (e.g. outbound emails/orders).

## Appendix B — CSP Enforcement Checklist (Phase S1.1 → Enforcement)

1. Deploy `Content-Security-Policy-Report-Only` with `report-uri https://ai-trader-api-jpl9.onrender.com/api/csp-report` (`/api/csp-report` enforces 30 req/min rate limit, 8 KB payload cap returning `413`, and query/fragment stripping on URIs).
2. Verify critical journeys in browser (Login/Passkey, Lightweight Charts, `QuantFieldCanvas` Three.js WebGL, WebSockets, Google Fonts) produce **0** violation logs in Render API logs.
3. Promote `Content-Security-Policy-Report-Only` → `Content-Security-Policy` in `vercel.json` once 7 days / full regression pass shows zero legitimate violations.

## Appendix C — Production Rollback Procedure

1. **Code Revert:** Revert the merged PR commit(s) on `main` via `git revert -m 1 <merge_commit_sha>` (never rewrite `main` history or rely on local branch deletion).
2. **Artifact Redeploy:**
   - **Frontend (Vercel):** Promote the previous verified deployment in Vercel Deployments (instant rollback) or trigger redeploy from reverted `main`.
   - **API (Render):** Trigger "Manual Deploy → Rollback to previous build" or redeploy from reverted `main`.
3. **Database & Env Verification:** Confirm `ENABLE_LIVE_TRADING=false` on both Render and Engine VPS; if a dependency upgrade (`drizzle-orm`) is reverted, re-run `drizzle-kit generate --check` / `drizzle-kit push` dry-run to confirm schema parity.
4. **Post-Rollback Health Checks:** Verify `GET /health` returns HTTP `200` (`db: connected`), `Origin: https://ai-trader.charan-cvs.dev` receives exact ACAO header, `Origin: https://evil-probe.invalid` receives no ACAO header, and `/login` loads cleanly.
