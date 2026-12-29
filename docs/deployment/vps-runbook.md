# Static-IP VPS Deployment Runbook

Step-by-step rollout of `apps/api` + `apps/engine` onto a dedicated static-IP VPS
(Hostinger / Excloud / any Ubuntu host), with `apps/web` on Vercel and Postgres on Neon.

> Prereqs: broker accounts (Groww TOTP + Upstox OAuth), a Neon database and a Vercel project.
> Env var names are authoritative in [production-checklist.md](./production-checklist.md).
> Sharing the VPS with other Node apps, Caddy, Dockge/Beszel, or Coolify? See [vps-multi-app-architecture.md](./vps-multi-app-architecture.md).

---

## Phase 0 · Decide the split

| Component | Where | Why |
|---|---|---|
| `apps/web` | Vercel | Static SPA, edge CDN |
| `apps/api` | VPS (or any long-running host) | Stateful sessions, rate limiting, cron |
| `apps/engine` | **VPS with static IP** | NSE INSP77559: order APIs must come from a pre-registered IP |
| Postgres | Neon | Managed, branching, backups |

One VPS can host both `api` and `engine` via `docker-compose.prod.yml`, and the VPS public IP
is the one you register with the brokers. If you separate them, the **engine** host's IP is the one
that must be registered.

## Phase 1 · Provision the VPS

1. Create an Ubuntu 22.04/24.04 (or equivalent) instance, 2 vCPU / 4 GB RAM minimum.
   `apps/engine` holds a long-lived market-data WebSocket plus the API process.
2. Note the **public IPv4**: this is the static IP for the brokers.
3. Keep generated SSH keys (`*.pem`, `*.key`, `*.pub`, `id_ed25519*`) gitignored (`chmod 600` on private keys) and never commit or document key material.
4. Restrict both the cloud Security Group and host firewall (`ufw`) to `22/tcp`, `80/tcp`, and `443/tcp`:
   ```bash
   apt-get update && apt-get upgrade -y
   ufw default deny incoming && ufw allow 22/tcp && ufw allow 80,443/tcp
   ufw enable
   ```
   Never expose 3000/3001 publicly: `docker-compose.prod.yml` already binds the engine to
   `127.0.0.1:3001`.
5. Install Docker:
   ```bash
   curl -fsSL https://get.docker.com | sh
   ```

## Phase 2 · Register the static IP with the brokers

- **Groww Developer Console**: add the VPS public IP to the allowed API origins.
- **Upstox**: register the same IP in the app settings before generating OAuth tokens.
- Buy/sell calls from any other IP are rejected by design (NSE circular INSP77559).

## Phase 3 · Configure secrets

1. Clone the repo on the VPS and create `.env` from `.env.example`.
2. Generate the required secrets:
   ```bash
   # 64-hex AES-256-GCM master key
   openssl rand -hex 32            # -> ENCRYPTION_MASTER_KEY
   openssl rand -base64 32         # -> BETTER_AUTH_SECRET (32+ chars)
   ```
3. Fill in every value listed under "apps/api" and "apps/engine" in
   [production-checklist.md](./production-checklist.md), including `DATABASE_URL` (Neon,
   `sslmode=require`), `UPSTASH_REDIS_REST_URL`/`TOKEN`, `GROWW_TOTP_*`, `UPSTOX_*`, broker names,
   and `FRONTEND_URL`/`BETTER_AUTH_URL` pointing at your real domains.
4. Keep `ENABLE_LIVE_TRADING=false` until Phase 8.

## Phase 4 · Validate configuration

```bash
bun x scripts/preflight-check.ts   # or: bun run scripts/preflight-check.ts
```
Fix every red check (DB reachability, master-key length, auth entropy, Redis, leader-lock flags)
before continuing. Do not deploy past a failing preflight.

## Phase 5 · Database

```bash
bun run db:migrate   # applies Drizzle migrations to Neon
bun run db:seed     # instruments, strategy templates, cost config, admin operator
```
Change the seeded admin password immediately after first login.

## Phase 6 · Build and start

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps
```
Both `api` and `engine` should report healthy (`/health` on 3000, `/ready` on 3001).

## Phase 7 · Put TLS in front

Put Caddy or Nginx on the VPS (or a Cloudflare Tunnel) terminating HTTPS for
`api.<domain>` and reverse-proxying to `127.0.0.1:3000`. Set `BETTER_AUTH_URL` to that HTTPS URL
and set both `VITE_API_URL` (`https://api.<domain>`) and `VITE_WS_URL` (`wss://api.<domain>`) on
Vercel, then redeploy the web app (without `VITE_API_URL`, `POST` requests hit Vercel static hosting
and return `405`).

## Phase 8 · Smoke test and paper burn-in

```bash
API_URL=https://api.<domain> ENGINE_URL=https://engine.<domain> bun run scripts/smoke-test.ts
```
Then run multi-day paper trading with `ENABLE_LIVE_TRADING=false` and watch:
- engine heartbeat (`/ready`) and the watchdog banner staying green
- broker reconciliation logs on every restart (`RECONCILE_ON_START=true`)
- fills/positions matching broker statements end-of-day

## Phase 9 · Go live (only after burn-in is clean)

1. Set `ENABLE_LIVE_TRADING=true` in `.env` on the host: the order routes refuse to place
   broker orders unless it is true, as an extra hard stop.
2. Enable with operator TOTP step-up in the UI (calls `POST /api/live/enable`).
3. Start small: 1 lot, tight risk caps in Settings → Risk Guardrails.
4. Know the kill switch: `POST /api/live/emergency-stop` cancels pending orders and squares off
   with protected limit orders.

## Rollback

```bash
docker compose -f docker-compose.prod.yml down          # stop
docker compose -f docker-compose.prod.yml up -d --build # previous image/tag
```
Positions survive restarts (they live in Postgres and the broker). Restoring old `.env` values is
enough to disable live trading (`ENABLE_LIVE_TRADING=false`).

## Teardown & Resource Hygiene

Terminating a cloud VM does **not** automatically remove all associated infrastructure:

- **Block volumes & snapshots:** Verify in the cloud console that the root/data EBS NVMe volume (along with provisioned IOPS/throughput) and any snapshots are deleted when retiring an instance, so unattached volumes are not left behind.
- **Reserved Public IPv4s:** Release any reserved static IP if the instance is permanently decommissioned (note: releasing an IP also invalidates its broker IP whitelist).
- **DNS & Vercel env:** Remove or update the `api.<domain>` DNS record and Vercel `VITE_API_URL` / `VITE_WS_URL` if moving hosts.

---

## S1.2R · Controlled Engine Replacement & Rollback Procedure

> **Current Parity Status (2026-12-28):** Running VPS container `ai-trader-engine` is `@sha256:b57de0e4...` (created `2026-12-21`), whereas published GHCR `main` (`5604f8d`) is `@sha256:a77b449d...`. Replace **only** upon explicit deployment approval using pinned manifest digests.

1. **Verify Artifact & Rollback Target:**
   - Record current running `ImageID` and `RepoDigests` (`docker image inspect ghcr.io/cvscharan/ai-trader-engine:latest`) as the rollback target.
   - Verify the target GHCR manifest digest (`ghcr.io/cvscharan/ai-trader-engine@sha256:<manifest_digest>`) from the passing `Publish Engine Image` workflow run.
2. **Quiesce & Graceful Shutdown:**
   - Confirm `ENABLE_LIVE_TRADING=false` in the target env file.
   - Stop container gracefully (`docker stop -t 30 ai-trader-engine`) so `TradingScheduler.stop()` halts cron tasks and `LeaderLockService.release()` releases the PostgreSQL advisory lock.
3. **Deploy Pinned Digest:**
   - Pull by immutable digest (`docker pull ghcr.io/cvscharan/ai-trader-engine@sha256:<digest>`), recreate `ai-trader-engine` with `ENABLE_LIVE_TRADING=false` and `json-file` log rotation (`max-size=10m`, `max-file=3`).
4. **Post-Restart Verification:**
   - Check `curl -sf http://127.0.0.1:3001/ready` returns `{"ready":true,"leader":true,"hostId":"engine-1"}`.
   - Confirm startup reconciliation (`ReconciliationService`), scheduler registration (`TradingScheduler started`), and `ENABLE_LIVE_TRADING=false` in logs.
5. **Rollback:** If `/ready` fails or errors appear, `docker stop -t 15 ai-trader-engine` and restart the recorded prior `ImageID` / `RepoDigest` (`ai-trader-engine:rollback-b57de0e4` retained on VPS).

## Option B Co-Location Preflight & Firewall Backup (`main` `80d6f8a`)
- **Pinned Candidate Digests (`linux/amd64`, verified pulled on VPS, disk `9.5G`/`45G` 22%):**
  - Engine: Registry index `ghcr.io/cvscharan/ai-trader-engine@sha256:7e4254469de38ba57e3592d20c5f257d64f77e1637f108a9154f6ddd8dd5dc34` (Platform manifest `sha256:ffdc2429ac89938efe25f0b846465382b74b8bc4f99471369f35f6bb03176001`)
  - API: Registry index `ghcr.io/cvscharan/ai-trader-api@sha256:1283706e334a84740971f673e1ae7fa47d95a5cc8b4335364dd75118c660636a` (Platform manifest `sha256:c1544f895504a9c3e82d8d3d27f79597a5a51cba83bbc1e8b8db91c89c2cf2b6`)
- **Firewall Backup & Safe Remediation (Do NOT run `netfilter-persistent reload` on live Docker host):**
  - `ufw` already allows `22/80/443` (IPv4 & IPv6), and `/etc/iptables/rules.v6` defaults to `INPUT ACCEPT` (filtered by UFW). However, `/etc/iptables/rules.v4` has `-A INPUT -j REJECT --reject-with icmp-host-prohibited` immediately after `22/tcp`, blocking UFW chains.
  - Running `netfilter-persistent reload` would flush runtime `ufw-*` and `DOCKER*` chains. Instead:
    1. Back up active & persistent rules: `sudo iptables-save > /tmp/iptables.active.bak` and `sudo cp /etc/iptables/rules.v4 /etc/iptables/rules.v4.bak`.
    2. Start a timed rollback guard in an independent SSH session before applying changes.
    3. Insert `80/tcp` and `443/tcp` `ACCEPT` rules before the `REJECT` rule in active `INPUT` (matching the `REJECT` rule spec dynamically) and add the same two lines before `REJECT` in `/etc/iptables/rules.v4` for reboot persistence.
    4. Verify `docker ps`, `curl -sf http://127.0.0.1:3001/ready`, and external `80/443`, then cancel the timed rollback.
- **Single-Writer & Mandatory Flags:** Stop standalone `ai-trader-engine` (`1d8d547`) gracefully (`docker stop -t 15 ai-trader-engine`) so `LeaderLockService` releases its advisory lock before starting Compose `engine`. Enforce `ENABLE_LIVE_TRADING=false` and `USE_DURABLE_ORDER_INTENTS=false` in both `.env.api` and `.env.engine`.

---

## S29-F.1 · Rollback & Disaster Recovery Runbook (Option B)

> **Render Status (`2026-12-29`):** `https://ai-trader-api-jpl9.onrender.com/health` returns `HTTP/2 503` (`x-render-routing: suspend`, free allowance exhausted). **Render is retained for historical configuration only and MUST NOT be treated as an active rollback target.**

### 1. Separated Rollback Matrix
| Layer | Known-Good Target | Rollback Action | Notes |
|---|---|---|---|
| **Frontend (Vercel)** | `dpl_JCJ79zdv8Y2EX3GERFYwRg5g2xFP` (`https://ai-trader-api.charan-cvs.dev`) | `vercel promote <prev-vps-dpl-id>` | Do **not** roll back to `dpl_GkksitZiEoUTHdD3CX5RYZqLMjP4` (it points to suspended Render). |
| **Control Plane API** | `ghcr.io/cvscharan/ai-trader-api@sha256:1283706e334a84740971f673e1ae7fa47d95a5cc8b4335364dd75118c660636a` | Pin previous compatible digest in `docker-compose.yml` + `docker compose up -d --no-deps api` | Keep `ENABLE_LIVE_TRADING=false` and `USE_DURABLE_ORDER_INTENTS=false`. |
| **Reverse Proxy (Caddy)** | `caddy:2.8-alpine@sha256:af32e97399febea808609119bb21544d0265c58a02836576e32a2d082c262c17` | Restore backed-up `Caddyfile` / `docker-compose.yml` | Verify `/metrics` & `/ready` return `403` externally. |
| **Trading Engine** | `1d8d547` (`sha256:52fec4c5...`) / `rollback-b57de0e4` | `docker stop -t 30 ai-trader-engine` then start rollback image | Single-leader lock (`0x41495452`) prevents duplicate schedulers. |
| **Database (Neon)** | Neon PITR / branch snapshot | Restore Neon branch; verify additive schema compatibility | Zero destructive migrations permitted during Sprint 29/30. |

### 2. Complete VPS Failure Recovery Procedure (Cold Host Rebuild)
1. **Provision New Host & Networking:** Provision Ubuntu 22.04/24.04 host; open `22/tcp`, `80/tcp`, `443/tcp` in Cloud Security Group + host firewall.
2. **Verify Single-Leader Fencing:** Before starting `ai-trader-engine` on the replacement host, confirm the old host is powered off or stop the old engine so `pg_advisory_lock(0x41495452)` / `leader_leases` is released (prevents duplicate schedulers).
3. **Update DNS:** Point `ai-trader-api.charan-cvs.dev` A record (`TTL 300`) to the new host's public IPv4.
4. **Restore Secrets & Compose:** Restore `.env.api`, `.env.engine` (`chmod 600`), `Caddyfile`, and pinned `docker-compose.yml` from operator's encrypted backup. Enforce `ENABLE_LIVE_TRADING=false` and `USE_DURABLE_ORDER_INTENTS=false`.
5. **Start & Verify:** `docker compose --env-file .env.api up -d` + start `ai-trader-engine`, verify `https://ai-trader-api.charan-cvs.dev/health` (`200`), `http://127.0.0.1:3001/ready` (`ready:true, leader:true`), and `https://ai-trader.charan-cvs.dev/` login.
6. **Target Objectives (Free-Tier Topology):** **RTO:** ~15–30 minutes (DNS propagation + image pull); **RPO:** `0` committed DB transactions (managed by Neon PostgreSQL). High availability is **not** claimed on a single VPS.
