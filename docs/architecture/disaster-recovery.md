# Disaster Prevention, Disaster Management & Disaster Recovery (DP / DM / DR)

> **Status:** Authoritative Resilience & Business Continuity Architecture (`ai-trading-monolith`)  
> **Scope:** Live Execution Safety (`apps/engine`), Control Plane (`apps/api`), Web Terminal (`apps/web`), PostgreSQL & Audit Trails, and Broker Failover.

---

## 1. Industry Taxonomy: Prevention vs. Management vs. Recovery

In quantitative and mission-critical financial trading, system resilience is divided into three distinct operational pillars:

```
┌────────────────────────────────────────────────────────────────────────┐
│               PILLAR 1: DISASTER PREVENTION (Avoidance)                │
│             Stop hazards BEFORE they can ever manifest                 │
│                                                                        │
│  • Single-Leader Advisory Lock (`pg_try_advisory_lock`)                │
│    Eliminates split-brain multi-master execution (zero double-orders)  │
│  • Order Idempotency Keys (UUIDv4) to prevent duplicate broker orders  │
│  • Pre-trade discipline guardrails (Max daily loss, position sizing)   │
│  • Mandatory Step-Up 2FA/TOTP before enabling live trading             │
│  • Immutable PostgreSQL audit logs (`INSERT`-only DB trigger)          │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Incident occurs (Network drop, crash, lag)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│               PILLAR 2: DISASTER MANAGEMENT (Containment)              │
│               Detect, isolate, and contain hazards IN-FLIGHT           │
│                                                                        │
│  • Heartbeat Watchdog (`apps/api/src/services/engine-watchdog.ts`)     │
│    5s cadence checking `engine_health.last_check`                      │
│  • Dead-Man's Switch / Automated Circuit Breaker (>35s heartbeat loss) │
│    Blocks all incoming paper/live order submissions (HTTP 503)         │
│  • Real-Time WebSocket Alerts (`engine_status` channel)                │
│  • Global UI Disconnect Banner & Disabled Action Buttons in Terminal   │
│  • Disarm-First Emergency Stop / Panic Kill Switch                     │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ System reboot or host failover
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│               PILLAR 3: DISASTER RECOVERY (Restoration)                │
│             Reconstruct state and restore operations AFTER a crash     │
│                                                                        │
│  • Startup Position Reconciliation against Groww & Upstox brokers      │
│    (`apps/engine/src/services/reconciliation.ts`)                      │
│  • Rebuilding in-memory position state from exchange truth             │
│  • PostgreSQL WAL Point-in-Time Recovery (PITR) & Secrets Escrowing    │
│  • Safe re-arming and square-off honor after process resurrection      │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Target Recovery Objectives (NSE Intraday 09:15–15:30 IST)

| Tier | Scope | Target RPO (Data Loss) | Target RTO (Recovery Time) |
|---|---|---|---|
| **Tier 1 (Critical Execution)** | Open live option positions, active fills, kill-switch | **0** (zero lost fills) | **< 30–60 seconds** |
| **Tier 2 (Core System Data)** | PostgreSQL (`audit_logs`, `live_fills`, `live_positions`, user configs) | **< 5 minutes** (WAL PITR) | **< 15 minutes** |
| **Tier 3 (Research & UI)** | Web frontend, historical candles, backtests, Kronos AI sidecar | **< 24 hours** | **< 30 minutes** |

---

## 3. Pillar 1: Disaster Prevention Safeguards

1. **Single-Leader Advisory Lock (`apps/engine/src/services/leader-lock.ts` — ✅ Implemented):**
   - **Hazard:** Running two instances of `apps/engine` simultaneously (e.g., during blue-green deployment, container restart race conditions, or autoscaling errors) causes **split-brain execution**, double order routing, and conflicting stop-losses.
   - **Prevention:** The engine process acquires a dedicated PostgreSQL session-level advisory lock (`pg_try_advisory_lock(0x41495452)`) on boot before initializing broker connections or starting reconciliation. If the lock is held, the secondary process exits immediately (fail-fast, default) or idles in hot-standby (`LEADER_LOCK_STANDBY_MODE=true`).
   - **Liveness & Readiness:** The `/ready` endpoint reports HTTP 200 only when both `engineReady` and `leaderLock.isLeader()` are true, allowing container orchestrators (Kubernetes / ECS / Docker Compose) to route traffic or hold standby replicas safely.
   - **Automatic Release:** PostgreSQL automatically releases the advisory lock as soon as the dedicated TCP session closes or upon ungraceful process crash.
2. **Idempotent Order Execution & Immutable Audit Logs:**
   - Every live order generates a deterministic UUID idempotency key (`live_fills`) to prevent duplicate order placement during network retries.
   - `audit_logs` is strictly `INSERT`-only (enforced via database trigger) for compliance with SEBI and NSE Circular INSP77559.
3. **Pre-Trade Risk & Discipline Guardrails:**
   - Mathematical checks in `packages/shared/src/discipline.ts` enforce max trades per day, daily max drawdown caps, and consecutive-loss cooldowns before orders reach the broker.

---

## 4. Pillar 2: Disaster Management & Continuity

1. **Engine Heartbeat Watchdog (`apps/api/src/services/engine-watchdog.ts`):**
   - Continuously monitors `engine_health.last_check` on a 5-second interval.
   - **Degraded Threshold (15s):** Flags the engine as `DEGRADED` and alerts operators in the header pill.
   - **Offline / Dead-Man Switch (35s):** Automatically trips the **Circuit Breaker**.
2. **Automated Order Rejection Circuit Breaker:**
   - While the circuit breaker is active, all paper order submissions (`/api/paper/order`) and live enablement attempts (`/api/live/enable`) are rejected with `503 Service Unavailable` (`ENGINE_CIRCUIT_BREAKER_ACTIVE`).
   - Order placement buttons in `apps/web` are automatically disabled with tooltips.
3. **Global Terminal Disconnect Warning Banner (`EngineCircuitBreakerBanner.tsx`):**
   - Broadcasts `engine_status` real-time events over WebSockets.
   - When the circuit breaker trips, a high-visibility red warning bar displays across every screen in the terminal.
4. **Disarm-First Emergency Kill Switch (`/api/live/emergency-stop`):**
   - **Exemption:** The Emergency Stop endpoint is **never blocked** by the circuit breaker.
   - Cancels pending orders and submits bounded marketable limit exits (`EMERGENCY_LIMIT_BUFFER_PCT`) to flatten account risk immediately.

---

## 5. Pillar 3: Disaster Recovery Safeguards

1. **Mandatory Startup Reconciliation (`apps/engine/src/services/reconciliation.ts`):**
   - `ENABLE_LIVE_TRADING=true` strictly requires `RECONCILE_ON_START=true`.
   - On engine reboot, open positions and fills are queried directly from the broker APIs (Groww & Upstox) and reconciled against PostgreSQL state before market data feeds or strategy runners are re-armed.
2. **Continuous WAL Archiving & Point-in-Time Recovery (PITR):**
   - Managed Postgres PITR (Neon / Cloud SQL) or `wal-g` / `pgBackRest` with continuous streaming to encrypted S3/GCS buckets.
3. **Secrets Escrowing:**
   - `ENCRYPTION_MASTER_KEY` and `BETTER_AUTH_SECRET` are stored in a dedicated Secrets Manager / KMS isolated from the application host.
4. **DR Verification Drills:**
   - **Monthly DB Restore Drill:** Restore a PITR snapshot into a staging database and verify `audit_logs`, `live_fills`, and `live_positions` integrity.
   - **Paper Chaos Drill:** Force-kill `apps/engine` mid-position in Paper mode and verify startup reconciliation recovers position state cleanly.
