# Phase S2.0 — Trading Integrity Architecture, Contracts & Verification Specs

> **Status:** S2.0 Architecture & Contract Freeze (Design Only — No S2 code implemented).  
> **Live Execution:** `ENABLE_LIVE_TRADING=false` enforced across API, Engine VPS, and CI.  
> **Infra Strategy:** Retain Vercel SPA + Render API + Neon PostgreSQL + Static-IP Engine VPS (`129.225.122.202`). No Kafka, Redis, or Kubernetes.

---

## S2.0A — Current-State Execution Audit (Code-Verified)

| Area | Current Implementation & File Reference | Severity | Finding / Gap |
|---|---|---|---|
| **Pre-submission idempotency** | `apps/engine/src/services/live-trading.ts` (`L240-275`, `L393`) | **P0 (Critical)** | Checks `liveFills.idempotencyKey` *before* `growwClient.placeOrder()`, swallows DB check errors (`catch` logs warn and continues), and writes `liveFills` *after* broker call. Crash/timeout between broker acceptance and DB insert allows duplicate retry. |
| **Concurrent fill & position writes** | `apps/engine/src/services/live-trading.ts` (`L519-605`) | **P0 (Critical)** | `handleOrderUpdate` fires unawaited `void (async () => { ... })()` DB writes without `db.transaction` or `SELECT ... FOR UPDATE` row locking. |
| **Ambiguous broker submissions** | `apps/engine/src/services/broker-router.ts` (`L85-97`) | **P0 (Critical)** | `GrowwBrokerAdapter.placeOrder` returns only `PENDING \| REJECTED` and does not pass `clientOrderId` / `orderTag`; no `AMBIGUOUS` state or order-book lookup before retry. |
| **Monetary precision** | `live-trading.ts` (`L296, 387, 647`), `paper-trading.ts` (`L296-370`), `reconciliation.ts` (`L258`) | **P0 (High)** | Authoritative prices, margins, and PnL use IEEE-754 JS `Number` + `.toFixed(2)`/`.toFixed(4)` instead of exact decimal arithmetic (`decimal.js`). |
| **Stale market data gate** | `apps/engine/src/services/` | **P0 (High)** | No tick/candle age rejection gate before entry signals (`MARKET_CLOSED` / `WARMING` reconnect checks missing). |
| **Reconciliation accuracy** | `apps/engine/src/services/reconciliation.ts` (`L19-44`, `L130-165`) | **P1 (High)** | Runs only at startup (`reconcileOnStart`); closes missing positions using `currentPrice` rather than broker tradebook fill price. |
| **Leader fencing** | `apps/engine/src/services/leader-lock.ts` (`L40-50`) | **P1 (Medium)** | Uses Postgres `pg_try_advisory_lock` on dedicated connection (`max: 1`), but lacks a monotonic `fencingEpoch` checked on DB writes during transient network partitions. |

---

## S2.0B — Durable Order-Intent Contract (`order_intents`)

Persist an `order_intents` row **before** any external broker HTTP call (`executionBroker.placeOrder`):

```sql
CREATE TABLE order_intents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES "user"(id),
  mode VARCHAR(10) NOT NULL CHECK (mode IN ('paper', 'live')),
  strategy_id UUID REFERENCES strategies(id),
  client_order_id VARCHAR(64) NOT NULL,
  idempotency_key VARCHAR(128) NOT NULL,
  fencing_epoch BIGINT NOT NULL,
  option_symbol VARCHAR(100) NOT NULL,
  side VARCHAR(4) NOT NULL CHECK (side IN ('BUY', 'SELL')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  limit_price NUMERIC(12, 4),
  state VARCHAR(24) NOT NULL,
  state_version INTEGER NOT NULL DEFAULT 1,
  broker_order_id VARCHAR(128),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  correlation_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, mode, idempotency_key),
  UNIQUE (client_order_id)
);
```

- **Local vs. External Guarantee:** `UNIQUE (user_id, mode, idempotency_key)` guarantees at-most-once local submission initiation. If the broker lacks idempotent `client_order_id` support, **blind retries are forbidden** on `AMBIGUOUS` — `BrokerOrderSyncService` must query `getOrderBook()` first to confirm `NOT_FOUND` vs `ACCEPTED`/`FILLED`.
- **Fencing:** Every `order_intents` state transition asserts `fencing_epoch = current_leader_epoch`.

---

## S2.0C — Order State Machine & Invariants

- **States:** `CREATED` → `SUBMITTING` → (`ACCEPTED` | `PARTIAL_FILL` | `FILLED` | `REJECTED` | `AMBIGUOUS`) → (`CANCEL_REQUESTED` → `CANCELLED` | `EXPIRED` | `FILLED`).
- **Terminal States:** `FILLED`, `REJECTED`, `CANCELLED`, `EXPIRED`.
- **Concurrency & Monotonicity Invariants:**
  1. Optimistic locking (`WHERE id = $1 AND state_version = $2`) + `SELECT ... FOR UPDATE` on fill/position updates.
  2. `filled_quantity` is strictly non-decreasing (`0 <= filled_quantity <= quantity`).
  3. Out-of-order broker events cannot regress a terminal state (`FILLED` ignores late `OPEN`/`PARTIAL` updates).
  4. Paper and Live intents/positions are isolated by `mode` + `ENABLE_LIVE_TRADING === 'true'` + `twoFactorVerifiedAt`.

---

## S2.0D — Financial Precision Policy

- **Authoritative Arithmetic:** Use `decimal.js` (`precision: 20`, `ROUND_HALF_UP`) for all price, fee, tax, margin, and PnL calculations; convert to fixed-scale strings (`NUMERIC(12,4)` for fill/avg prices, `NUMERIC(14,2)` for INR ledger cash/PnL) only on DB write.
- **Tick & Lot Rules:** Quantize order limit prices to instrument `tickSize` (`0.05` INR for NSE F&O) and quantities to integer multiples of `lotSize`.
- **Atomic Ledger:** Wrap fill persistence + `live_positions` / `paper_positions` mutation + cash/margin balance update + `audit_logs` insert in a single `db.transaction`.

---

## S2.0E — Market Data Freshness & Risk Integrity

- **Data-Type Freshness Thresholds:**
  - Live ticks (`upstox-ws`): `MAX_TICK_AGE_MS = 5_000` (exchange timestamp vs. UTC now; reject out-of-order `tickTs < lastTickTs`).
  - 1m / 5m candles: interval-aligned completeness check (`barEnd <= now`).
  - Reconnect warmup: mark feed `WARMING` after WS reconnect until a fresh snapshot arrives.
  - Clock skew: track NTP/exchange drift; halt new entries if skew > `2_000ms`.
- **Kill-Switch Priority:** Stale-data gates **MUST block risk-increasing entries**, and **MUST NEVER block** cancellations, stop-loss exits, or `emergencyStop`.

---

## S2.0F — Reconciliation & Operational Resilience

- **Startup & Continuous Reconciliation:** Mandatory `reconcileOnStart` + 60s continuous drift loop comparing Postgres `open` positions & `AMBIGUOUS`/`SUBMITTING` intents against `executionBroker.getPositions()` and `getOrderBook()`.
- **Emergency Stop Under Partial Failure:** `command-processor.ts` (`L369-417`) continues closing remaining positions/cancelling open orders even if one leg fails, aggregating errors and alerting via Telegram.

---

## S2.0G — Broker Simulator & Fault-Injection Acceptance Matrix

Before enabling any S2 code in paper/live burn-in, a deterministic `SimulatedBrokerAdapter` must pass all 18 fault-injection scenarios in disposable Postgres:
1. Duplicate signal / idempotency key → 1 broker submission.
2. HTTP timeout *before* broker acceptance → `AMBIGUOUS` → `getOrderBook` = `NOT_FOUND` → safe resolution.
3. HTTP timeout *after* broker acceptance → `AMBIGUOUS` → `getOrderBook` = `OPEN`/`FILLED` → **0** duplicate orders.
4. Engine crash after `SUBMITTING` commit / DB commit failure rollback.
5. Duplicate fill webhooks, partial fills, out-of-order `COMPLETE` before `PARTIAL`, late fill after `CANCEL_REQUESTED`.
6. Broker rejection, broker 503 outage, concurrent worker race, leader failover/fencing epoch bump.
7. Stale tick rejection on entry vs. `emergencyStop` bypass, decimal rounding boundaries (`0.05` tick), unauthorized/cross-mode isolation.

---

## Appendix A — Webhook Durability ADR (Phase S1.1)

- Reuses Better Auth `verification` (`id = 'wh:<sha256>'`, `REPLAY_TTL_MS = 660_000`) inside the same `db.transaction` as `marketNews` insert. Replace with a dedicated `webhook_deliveries` table if future webhooks trigger non-transactional side effects.

## Appendix B — S1.4 CSP Enforcement Readiness Checklist

1. **Collector Verified (`INTEGRATION_VERIFIED` + `PRODUCTION_VERIFIED`):** `POST /api/csp-report` enforces 30 req/min rate limit, 8 KB payload limit (`413`), query/fragment URI stripping, and returns `204`.
2. **Observation Plan (7-day window):** Confirm synthetic and real violation reports appear sanitized in Render logs across: Better Auth & Passkeys, Lightweight Charts, Three.js `QuantFieldCanvas`, WebSockets, Google Fonts, and API `connect-src`.
3. **Enforcement Gate:** Promote `Content-Security-Policy-Report-Only` → `Content-Security-Policy` in `vercel.json` only after confirming reporting pipeline delivery and 0 legitimate violations.

## Appendix C — Production Rollback Procedure

1. Revert merged PR commit(s) on `main` via `git revert -m 1 <merge_commit_sha>` (never rewrite `main`).
2. Roll back Vercel (promote prior deployment) and Render (rollback to previous build).
3. Verify `ENABLE_LIVE_TRADING=false` on Render & Engine VPS (`ssh ai-trader`), and check `drizzle-kit push` dry-run if ORM changed.
4. Confirm `GET /health` (`200`), CORS exact/evil origin behavior, and `/login` load.
