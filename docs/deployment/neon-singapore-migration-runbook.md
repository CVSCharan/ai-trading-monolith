# Neon PostgreSQL Migration Runbook: `aws-us-east-2` (Ohio) → `aws-ap-southeast-1` (Singapore)

> **Status:** `PREPARED — HOLD` (Requires separate owner release authorization before execution; do NOT execute during live market hours or active S29-F sessions).
> **Source Project:** `square-term-39311899` (`Groww-AI-Trading`, PostgreSQL `18.7`, `12 MB`, `34` tables, `aws-us-east-2`)
> **Target Region:** `aws-ap-southeast-1` (Singapore, PostgreSQL `18`, measured VPS TCP RTT `50.2–51.7 ms` vs `214.5–300.4 ms` Ohio)

---

## 14-Step Controlled Migration Procedure

1. **Maintenance Window Outside Supported Market Activity:** Schedule outside `09:00–15:45 IST` (NSE/BSE/MCX) and outside US/MCX evening sessions (e.g., Saturday/Sunday IST).
2. **Verified Pre-Migration Backup & Restore Capability:** Take a clean logical dump (`pg_dump --format=custom --no-owner --no-acl`) from Ohio (`square-term-39311899`) and record row counts for all `34` tables (`market_news`, `paper_trades`, `strategies`, `user`, `session`, `audit_logs`, etc.).
3. **Write Freeze Covering Every Database Writer:** Pause/disable external webhooks (n8n Altare news ingestion) and put `ai-trader-caddy` into maintenance mode (`503` Maintenance) or stop `ai-trader-api` so zero API/webhook/backtest/news writers hit Ohio.
4. **Graceful Engine Shutdown & Verified Leadership Release:** Run `docker stop -t 30 ai-trader-engine` so `TradingScheduler.stop()` halts cron tasks and `LeaderLockService.release()` releases `pg_advisory_lock(0x41495452)`. Confirm `docker ps` shows **0** running engine containers.
5. **Prevent Split-Brain Execution Across Both Databases:** PostgreSQL advisory locks are instance-local; Ohio and Singapore could independently grant `0x41495452` if two engines pointed at different DBs. Keep `ai-trader-engine` stopped on ALL hosts and verify `pg_locks` has zero `0x41495452` locks before starting data transfer.
6. **Final Consistent Data Transfer:** Run `pg_dump` (after write freeze + engine stop) from Ohio and `pg_restore` into the new Singapore (`aws-ap-southeast-1`) Neon project (`PostgreSQL 18`). Expected transfer time for `12 MB`: `< 30 seconds`.
7. **Schema & Trading-Data Reconciliation:** Compare table counts (`34`), row counts (`user`, `user_profiles`, `paper_portfolios`, `paper_trades`, `strategies`, `audit_logs`, `order_intents`), sequence `last_value`s, constraints, and indexes between Ohio and Singapore.
8. **Coordinated API & Engine Connection-String Update:** Update `DATABASE_URL` (pooled `-pooler.c-5.ap-southeast-1.aws.neon.tech`) in `.env.api` and `.env.engine` (`chmod 600`), keeping `ENABLE_LIVE_TRADING=false` and `USE_DURABLE_ORDER_INTENTS=false`.
9. **Single-Leader Verification on Target Database:** Start `ai-trader-api` + `ai-trader-caddy`, then start `ai-trader-engine`. Verify `http://127.0.0.1:3001/ready` returns `{"ready":true,"leader":true,"hostId":"engine-1"}` on Singapore.
10. **Authentication & WebSocket Verification:** Verify `https://ai-trader.charan-cvs.dev/` login, session persistence, `/api/market/ws` `101 Switching Protocols`, and `/metrics`/`/ready` `403`.
11. **Paper-Trading Safety Verification:** Confirm `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false`, `0` live broker calls.
12. **Performance & Runtime Qualification:** Run 100-sample `/health` and authenticated endpoint latency check; verify `p95 < 500 ms`.
13. **Point of No Return & Explicit Rollback Criteria:**
    - **Before target accepts new writes:** Rollback is restoring `.env.api`/`.env.engine` to Ohio `DATABASE_URL` after stopping engine + API.
    - **Point of No Return:** Once Singapore accepts any post-cutover user/trading write, **do NOT blindly switch back to stale Ohio**; either forward-fix on Singapore or reconcile/replay delta writes back to Ohio before switching.
14. **Old Database Retention:** Retain Ohio (`square-term-39311899`) read-only for **at least 7 days** as a cold forensic/rollback snapshot before retirement.
