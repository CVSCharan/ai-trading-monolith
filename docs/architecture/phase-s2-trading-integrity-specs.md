# Phase S2.0R — Trading Integrity Architecture, Contracts & Verification Specs

> **Status:** S2.0R Contract Refinement (Conditionally Reviewed — Awaiting Final Contract Freeze before S2.1/S2.2 Implementation).  
> **Live Execution:** `ENABLE_LIVE_TRADING=false` enforced across API, Engine VPS, and CI.  
> **Infra Strategy:** Retain Vercel SPA + Render API + Neon PostgreSQL + Static-IP Engine VPS (`129.225.122.202`). No Temporal, Kafka, Redis, or Kubernetes.

---

## S2.0A — Current-State Execution Audit (Code-Verified)

| Area | Current Implementation & File Reference | Severity | Finding / Gap |
|---|---|---|---|
| **Pre-submission idempotency** | `apps/engine/src/services/live-trading.ts` (`L240-275`, `L393`) | **P0 (Critical)** | Checks `liveFills.idempotencyKey` *before* `growwClient.placeOrder()`, swallows DB check errors (`catch` logs warn and continues), and writes `liveFills` *after* broker call. Crash/timeout between broker acceptance and DB insert allows duplicate retry. |
| **Concurrent fill & position writes** | `apps/engine/src/services/live-trading.ts` (`L519-605`) | **P0 (Critical)** | `handleOrderUpdate` fires unawaited `void (async () => { ... })()` DB writes without `db.transaction` or `SELECT ... FOR UPDATE` row locking. |
| **Ambiguous broker submissions** | `apps/engine/src/services/broker-router.ts` (`L85-97`) | **P0 (Critical)** | `GrowwBrokerAdapter.placeOrder` returns only `PENDING \| REJECTED` and does not pass `clientOrderId` / `orderTag`; no `AMBIGUOUS` state or order-book lookup before retry. |
| **Monetary precision** | `live-trading.ts` (`L296, 387, 647`), `paper-trading.ts` (`L296-370`), `reconciliation.ts` (`L258`) | **P0 (High)** | Authoritative prices, margins, and PnL use IEEE-754 JS `Number` + `.toFixed(2)`/`.toFixed(4)` instead of exact decimal arithmetic (`decimal.js`). |
| **Stale market data gate** | `apps/engine/src/services/` | **P0 (High)** | No data-type-specific quote/candle freshness gate before entry signals (`MARKET_CLOSED` / `WARMING` reconnect checks missing). |
| **Reconciliation accuracy** | `apps/engine/src/services/reconciliation.ts` (`L19-44`, `L130-165`) | **P1 (High)** | Runs only at startup (`reconcileOnStart`); closes missing positions using `currentPrice` instead of marking discrepancy unresolved when authoritative fill price is absent. |
| **Leader fencing** | `apps/engine/src/services/leader-lock.ts` (`L40-50`) | **P1 (Medium)** | Uses Postgres `pg_try_advisory_lock` on dedicated connection (`max: 1`), but lacks a monotonic `fencingEpoch` checked on DB writes during transient network partitions. |

---

## S2.0B — Durable Order-Intent Contract (`order_intents` + `order_submission_attempts`)

Persist an `order_intents` row **before** any external broker HTTP call, and **never hold a database transaction open while waiting for a broker HTTP response**.

### Distinct Identifiers
- `intent_id` (UUID PK): Internal durable order identity.
- `idempotency_key`: Duplicate logical request prevention scoped by `(user_id, trading_account_id, execution_mode, idempotency_key)`.
- `request_fingerprint` (SHA-256 of canonical symbol/side/qty/orderType/price/product): Reject reuse of an `idempotency_key` with a materially different payload (`409 Conflict`).
- `client_order_id`: Stable broker-facing correlation tag (where supported).
- `broker_order_id`: External broker order identity.
- `submission_attempt_id`: Individual HTTP submission attempt row (`order_submission_attempts`).
- `broker_fill_id`: Independent fill deduplication key (`UNIQUE` in `live_fills`).
- `correlation_id`: End-to-end audit & log tracing UUID.
- `fencing_epoch`: Monotonic leader epoch asserted on every state write.
- `state_version`: Optimistic concurrency integer (`WHERE id = $1 AND state_version = $2`).

### Proposed Schema (`order_intents`)
```sql
CREATE TABLE order_intents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES "user"(id),
  trading_account_id VARCHAR(64) NOT NULL,
  execution_mode VARCHAR(10) NOT NULL CHECK (execution_mode IN ('paper', 'live')),
  broker VARCHAR(20) NOT NULL CHECK (broker IN ('paper', 'groww', 'upstox')),
  strategy_id UUID REFERENCES strategies(id),
  idempotency_key VARCHAR(128) NOT NULL,
  request_fingerprint CHAR(64) NOT NULL,
  client_order_id VARCHAR(64) NOT NULL,
  broker_order_id VARCHAR(128),
  fencing_epoch BIGINT NOT NULL,
  lease_owner VARCHAR(64),
  lease_expires_at TIMESTAMPTZ,
  option_symbol VARCHAR(100) NOT NULL,
  side VARCHAR(4) NOT NULL CHECK (side IN ('BUY', 'SELL')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  filled_quantity INTEGER NOT NULL DEFAULT 0 CHECK (filled_quantity >= 0 AND filled_quantity <= quantity),
  limit_price NUMERIC(12, 4),
  state VARCHAR(24) NOT NULL,
  state_version INTEGER NOT NULL DEFAULT 1,
  last_error TEXT,
  correlation_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, trading_account_id, execution_mode, idempotency_key),
  UNIQUE (client_order_id)
);
```

### Broker Capability & Ambiguity Policy
| Broker | `clientOrderId` / Tag Support | Order Book Lookup | Ambiguity Policy |
|---|---|---|---|
| **Groww (`groww-client.ts`)** | Partial / verify tag field | `getOrderBook()` | On timeout/5xx → `AMBIGUOUS`; **zero blind retries**; reconcile via `getOrderBook()` before any retry |
| **Upstox (`upstox-client.ts`)** | `tag` supported | `getOrderBook()` | On timeout/5xx → `AMBIGUOUS`; query by `tag` / `order_id` before retry |
| **Simulated (`SimulatedBrokerAdapter`)** | Full deterministic support | Full | Fault-injection harness for all 28 scenarios |

- **Fencing & Lease:** Database `fencing_epoch` prevents stale DB writes after lease expiry, but cannot prevent an already-dispatched HTTP call if a worker loses its lease mid-flight; therefore atomic intent claiming + lease ownership + conservative `AMBIGUOUS` recovery are all mandatory.

---

## S2.0C — Order State Machine & Invariants

- **States:** `CREATED` → `CLAIM_PENDING` → `SUBMITTING` → (`ACCEPTED` | `PARTIAL_FILL` | `FILLED` | `REJECTED` | `AMBIGUOUS`) → (`CANCEL_REQUESTED` → `CANCELLED` | `EXPIRED` | `FILLED`).
- **Terminal States:** `FILLED`, `REJECTED`, `CANCELLED`, `EXPIRED`.
- **Invariants:**
  1. Validated typed transition function rejects illegal jumps (e.g. `FILLED → ACCEPTED`).
  2. `filled_quantity` is strictly monotonic (`0 <= prev <= next <= quantity`).
  3. Out-of-order broker events cannot regress a terminal state.
  4. Duplicate fill events are dropped independently via `UNIQUE (broker, broker_fill_id)`.

---

## S2.0D — Financial Precision Policy

- **Arithmetic:** Use `decimal.js` (proposed default `precision: 20, rounding: ROUND_HALF_UP`, subject to final max-exposure verification) for all prices, quantities, fees, taxes, margins, and realized/unrealized PnL; never use JS `Number` for authoritative calculations.
- **Instrument-Specific Tick & Lot:** Quantize prices to `instrument.tickSize` (from `instruments` table, not hardcoded `0.05`) respecting order intent (`FLOOR` vs `CEIL` vs `ROUND` by side/limit type), and quantities to integer multiples of `instrument.lotSize`.
- **Atomic Ledger:** Fill, position, cash/margin balance, and `audit_logs` mutations execute inside a single `db.transaction` with row-level `FOR UPDATE` locking; API responses serialize authoritative monetary fields as decimal strings.

---

## S2.0E — Market Data Freshness & Risk Integrity

- **Configurable Data-Type Policies:** Thresholds depend on data type (`live_tick`, `candle_1m`, `broker_quote`), instrument, and strategy (no universal 5s threshold).
- **Timestamp Separation:** Track `exchange_ts`, `ingested_ts`, and NTP/exchange `clock_skew_ms`; reject out-of-order ticks (`exchange_ts < last_exchange_ts`).
- **Reconnect & Market Closure:** Mark WS feed `WARMING` on reconnect until a fresh snapshot arrives; enforce `nse-holidays.ts` & `markets.ts` session state.
- **Risk-Reducing & Emergency Policy:** Stale data blocks **new/increasing exposure**, but **MUST NEVER block** `emergencyStop` or order cancellations. Risk-reducing closures use a separate conservative policy (bounded limit/market exit per broker rules).

---

## S2.0F — Reconciliation & Operational Resilience

- **Multi-Trigger Reconciliation:**
  1. **Engine startup** (mandatory before enabling entries)
  2. **Leadership change** (mandatory before new submissions)
  3. **WebSocket reconnect** (recover missed events)
  4. **Ambiguous submission** (immediate targeted `getOrderBook()` lookup)
  5. **Partial fill / discrepancy** (quarantine affected account/intent on drift)
  6. **Emergency stop** (confirm all open orders/exposure)
  7. **Configurable periodic timer** (respecting Groww/Upstox API rate limits)
- **No Fabricated Fills:** If an authoritative broker fill price is unavailable for a missing position, record the discrepancy as `UNRESOLVED_QUARANTINED` for operator resolution — never fabricate PnL from `currentPrice`.

---

## S2.0G — Expanded 28-Scenario Fault-Injection Acceptance Matrix (Design Only)

All 28 scenarios must pass against `SimulatedBrokerAdapter` + disposable Postgres before S2 completion:
- **Order Identity & Submission (1–6):** Concurrent duplicate requests; same `idempotency_key` + different payload (`409`); crash before submission; timeout before acceptance; timeout after acceptance; crash after acceptance before local commit.
- **Broker Lifecycle (7–12):** Immediate full fill; multiple partial fills; duplicate fill events; out-of-order `COMPLETE` before `PARTIAL`; late fill after `CANCEL_REQUESTED`; broker rejection & expiry.
- **Concurrency & Recovery (13–18):** Concurrent execution workers; leader failover during submission; stale worker after lease expiry; DB TX rollback; DB outage & recovery; broker outage & reconnect.
- **Financial Correctness (19–22):** Decimal precision boundaries; instrument-specific tick & lot validation; atomic fill + position updates; fees/taxes & realized/unrealized PnL reconciliation.
- **Security & Risk (23–28):** Cross-user & cross-account isolation; paper/live isolation; stale quote entry rejection; emergency stop under partial broker failure; `ENABLE_LIVE_TRADING=false` after restart; AI signal cannot bypass risk gateway.

---

## Sprint 24 Implementation Slices (Prepared — Awaiting S2.0R Approval)

- **Slice S2.1 (Durable Order Intents):** Additive Drizzle migration (`order_intents`, `order_submission_attempts`) behind `USE_DURABLE_ORDER_INTENTS=false` feature flag; atomic claim + canonical request fingerprint + `SimulatedBrokerAdapter` scenarios 1–6 & 13–18.
- **Slice S2.2 (Execution State Machine & Recovery):** Typed transition validator, `AMBIGUOUS` order-book resolver, monotonic `filled_quantity` + `broker_fill_id` deduplication, scenarios 7–12 & 19–28.

---

## Appendix A — Webhook Durability ADR (Phase S1.1)

- Reuses Better Auth `verification` (`id = 'wh:<sha256>'`, `REPLAY_TTL_MS = 660_000`) inside the same `db.transaction` as `marketNews` insert.

## Appendix B — S1.4 CSP Enforcement Readiness Checklist

1. **Collector (`INTEGRATION_VERIFIED` + `PRODUCTION_VERIFIED` HTTP 204):** 30 req/min rate limit, 8 KB (`413`), URI query/fragment sanitization.
2. **Observation Plan (7-day window):** Confirm sanitized synthetic & real violation reports appear in Render logs across Better Auth/Passkeys, Lightweight Charts, Three.js `QuantFieldCanvas`, WebSockets, Google Fonts, and API `connect-src`.
3. **Isolation Note:** Vercel PR previews currently target the production API; prevent preview-origin financial mutations until an isolated API is available.

## Appendix C — Production Rollback Procedure

1. `git revert -m 1 <merge_commit_sha>` on `main`.
2. Roll back Vercel (promote prior deployment) and Render (rollback to previous build).
3. Verify `ENABLE_LIVE_TRADING=false` on Render & Engine VPS, `GET /health` (`200`), CORS exact/evil origin behavior, and `/login`.
