# Disaster Recovery (DR) Strategy & Business Continuity

> **Status:** Authoritative DR Runbook & Architecture (`ai-trading-monolith`)  
> **Scope:** Live Execution Safety (`apps/engine`), PostgreSQL & Audit Logs (`apps/api`), Secrets Escrowing, and Failover Drills.

---

## 1. Target Recovery Objectives (NSE Intraday 09:15–15:30 IST)

| Tier | Scope | Target RPO | Target RTO |
|---|---|---|---|
| **Tier 1 (Critical)** | Open live option positions, active fills, kill-switch | **0** (zero lost fills) | **< 30–60 seconds** |
| **Tier 2 (Core Data)** | PostgreSQL (`audit_logs`, `live_fills`, `live_positions`, user configs) | **< 5 minutes** (WAL PITR) | **< 15 minutes** |
| **Tier 3 (Research/UI)** | Web frontend, historical candles, backtests, Kronos AI sidecar | **< 24 hours** | **< 30 minutes** |

---

## 2. Implemented Safeguards

1. **Mandatory Startup Reconciliation (`apps/engine/src/services/reconciliation.ts`):**
   - `ENABLE_LIVE_TRADING=true` requires `RECONCILE_ON_START=true` (`apps/engine/src/index.ts`).
   - On engine boot, open positions and fills are reconciled against broker state and PostgreSQL before market data feeds or schedulers accept signals.
2. **Graceful Shutdown (`SIGTERM` / `SIGINT`):**
   - Both `apps/api` and `apps/engine` drain connections cleanly on termination signals.
3. **Idempotent Order Execution & Immutable Audit Logs:**
   - Every live order carries a deterministic UUID idempotency key (`live_fills`) to prevent duplicate order placement during retries.
   - `audit_logs` is `INSERT`-only (enforced via DB permissions and trigger) for NSE Circular INSP77559 compliance.
4. **Disarm-First Emergency Kill Switch:**
   - Cancels pending orders and submits bounded marketable limit exits (`EMERGENCY_LIMIT_BUFFER_PCT`), usable via UI, API, or out-of-band CLI.
5. **Engine Heartbeat Watchdog & Circuit Breaker (`apps/api/src/services/engine-watchdog.ts`):**
   - API server continuously monitors `engine_health.last_check` on a 5-second cadence.
   - **Degraded Threshold (15s):** If heartbeats lag past 15s, engine is flagged `DEGRADED` and UI alerts the operator.
   - **Offline / Dead-Man Switch (35s):** If no heartbeat is received within 35s, the **Automated Circuit Breaker TRIPS**.
   - **Protection:** All live order placement (`/api/live/enable`) and paper order placement (`/api/paper/order`) are rejected with `503 Service Unavailable` (`ENGINE_CIRCUIT_BREAKER_ACTIVE`).
   - **Real-Time UI Circuit Breaker:** Broadcasts `engine_status` event over WebSocket to all active frontend sessions. The web terminal displays a prominent top warning banner and disables order submission buttons.
   - **Emergency Exits Preserved:** Emergency stop (`/api/live/emergency-stop`) is never blocked by the circuit breaker, allowing square-off commands to remain queued.

---

## 3. Production DR Architecture & Gaps to Close

### A. Broker-Side Protective Stop-Loss
- **Rule:** Never rely exclusively on in-memory engine stop-loss checks.
- **Practice:** Submit a resting **SL-L** protective order at the broker on live entry (and trail it as SL moves) so downside remains capped if the VPS or network drops mid-trade.

### B. Single-Leader Lock & Heartbeat Watchdog
- **Split-Brain Prevention:** Acquire a PostgreSQL advisory lock (`pg_try_advisory_lock`) at `apps/engine` startup so a standby instance can never double-execute alongside an active engine.
- **Heartbeat Monitor:** Alert operators and auto-pause *new* entries if `engine_health` misses 2 consecutive heartbeats during market hours.

### C. Dual-Broker Data Failover (`Groww ↔ Upstox`)
- If the primary WebSocket feed stalls for > 10s during market hours, fail over market-data ticks to the secondary broker and block new entries while keeping exit / `15:15 IST` square-off active.

### D. PostgreSQL Point-in-Time Recovery (PITR) & Key Escrowing
- **Continuous WAL Archiving:** Use managed Postgres PITR (Neon/RDS/Cloud SQL) or `wal-g` / `pgBackRest` to encrypted object storage (S3/GCS/R2) — daily `pg_dump` alone leaves a 24-hour RPO gap.
- **Secrets Escrowing:** Store `ENCRYPTION_MASTER_KEY` and `BETTER_AUTH_SECRET` in a dedicated Secrets Manager / KMS separate from the database host. Without `ENCRYPTION_MASTER_KEY`, restored `broker_credentials` and `2FA` secrets cannot be decrypted.

---

## 4. DR Verification Drills
- **Monthly DB Restore Drill:** Restore a PITR snapshot into a staging database and verify `audit_logs`, `live_fills`, and `live_positions` integrity.
- **Paper Chaos Drill:** Terminate `apps/engine` mid-position in Paper mode and verify startup reconciliation recovers position state and honors square-off cleanly.
