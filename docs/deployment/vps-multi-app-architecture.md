# VPS Multi-App Hosting, Docker + Caddy & Ops Monitoring Guide

This guide documents the recommended **backend-only VPS architecture** for running `ai-trading` (`apps/api` + `apps/engine`) alongside 3–4 other Node.js server apps and an optional OpenBot gateway on a single Indian VPS.

> **Core rule:** Frontends stay on **Vercel** (`https://ai-trader.charan-cvs.dev/`, `₹0`). The VPS runs **backend services only** so heavy frontend builds never compete with live market execution.

---

## 1. Provider & Capacity Selection

| Setup | Provider & Tier | Specs (Mumbai / India) | Monthly Cost (incl. 18% GST) | Billing | Best For |
|---|---|---|---|---|---|
| **Lean Pro (Recommended)** | **Excloud `t1a.medium`** | 2 vCPU, **4 GB RAM**, 40 GB NVMe, Static IPv4 | **~₹1,185 / mo** | Hourly INR (UPI / Razorpay, ₹0 upfront) | `ai-trading` + 3–4 Node APIs + Caddy + Dockge + Beszel + OpenBot gateway |
| **Coolify / PaaS UI** | **Excloud `m1a.large`** | 2 **Dedicated** vCPU, **8 GB RAM**, 60 GB NVMe, Static IPv4 | **~₹2,010 / mo** | Hourly INR (UPI / Razorpay, ₹0 upfront) | Coolify Git-push PaaS UI + 4–5 Node apps + dedicated CPU headroom |
| **Lowest Fixed Rate** | **Hostinger KVM 2** | 2 vCPU, **8 GB RAM**, 100 GB NVMe, Static IPv4 | **~₹827 / mo** *(effective)* | **~₹19,855 upfront** (24-mo sale + 10% coupon) | Lowest long-term monthly cost if comfortable paying 2 years upfront |
| **Temporary API-Only Test** | **Render Free** | 512 MB RAM, 0.1 vCPU (no Static IP) | **₹0 / mo** | Free (sleeps after 15m idle) | Testing `apps/api` login/demo/pulse on Vercel *before* provisioning a VPS (cannot run `apps/engine`) |

*(Other monthly alternatives: Hetzner Singapore `CPX32` 8 GB ~€33/mo, Vultr Mumbai 8 GB ~$40/mo, DigitalOcean Bangalore 8 GB ~$48/mo.)*

---

## 2. Why Docker + Caddy (Not Bare PM2 + Nginx)

1. **Credential Isolation (FinTech Security):** `apps/engine` holds `ENCRYPTION_MASTER_KEY` and broker TOTP secrets. Under PM2 running as one OS user, a compromised Node app can read `ai-trading`'s `.env`. Docker isolates each app's filesystem, environment variables, and network, and runs `api`/`engine` as non-root `appuser`.
2. **Runtime Separation:** `ai-trading` runs on **Bun 1.3.x**, while other server apps may require Node 20 or Node 22. Containers prevent version conflicts.
3. **Hard Memory Limits:** Docker `mem_limit` prevents a memory leak in another Node app from triggering Linux OOM-kill on `apps/engine`.
4. **Automatic TLS & WebSockets:** **Caddy** automatically provisions/renews Let's Encrypt certificates and proxies `wss://` WebSockets out of the box without manual Certbot cron jobs or Nginx `Upgrade` blocks.

---

## 3. Production Stack Layout (`t1a.medium` 4 GB)

| Component | Role | Approx. RAM | Exposure |
|---|---|---|---|
| **Caddy** | HTTPS + `wss://` reverse proxy | ~40 MB | Public `80`, `443` |
| **`apps/api`** | Elysia REST + `/api/market/ws` | ~200 MB | `127.0.0.1:3000` → `https://api.charan-cvs.dev` |
| **`apps/engine`** | Live/paper strategy runner + broker WS | ~250 MB | **`127.0.0.1:3001` only (never public)** |
| **3–4 Node Apps** | Other backend APIs / workers | ~150–250 MB each | `127.0.0.1:<port>` → Caddy subdomains |
| **Dockge** | Lightweight Docker Compose web UI | ~35 MB | **`127.0.0.1:5001` only** (SSH tunnel / Tailscale) |
| **Beszel** | Server & container metrics + Disk/RAM alerts | ~45 MB | **`127.0.0.1:8090` only** (SSH tunnel / Tailscale) |
| **OpenBot** *(optional)* | Advisory agent gateway (external LLM API) | ~150–300 MB | Outbound + read-only `DEMO` access to `api` |

Total baseline memory is **~1.6–1.9 GB**, leaving >2 GB free on a 4 GB instance.

---

## 4. Caddy Reverse Proxy Example (`/etc/caddy/Caddyfile`)

```caddyfile
api.charan-cvs.dev {
    reverse_proxy 127.0.0.1:3000
}

nodeapp2.charan-cvs.dev {
    reverse_proxy 127.0.0.1:4000
}
```

- `apps/engine` (`127.0.0.1:3001`) has **no Caddy route** and is unreachable from the internet.
- On Vercel (`ai-trading`), set `VITE_API_URL=https://api.charan-cvs.dev` and `VITE_WS_URL=wss://api.charan-cvs.dev`.

---

## 5. Crash Prevention, Disk Alerts & Security Rules

1. **Disk & RAM Alerts (Prevent Disk-Full Corruption):**
   - Configure **Beszel** alerts for **Disk > 80%**, **RAM > 85%**, and **Container Down** routed to your existing Telegram bot (`TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID`) or webhook.
   - Schedule a weekly Docker cleanup cron to prune unused build caches and dangling images:
     ```bash
     0 3 * * 0 docker image prune -af --filter "until=168h" && docker builder prune -af --filter "until=168h"
     ```
2. **4 GB Swapfile (OOM Guard):**
   ```bash
   fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
   echo '/swapfile none swap sw 0 0' >> /etc/fstab
   ```
3. **Firewall (`ufw`):** Allow only `22/tcp`, `80/tcp`, and `443/tcp`. Access **Dockge** and **Beszel** via SSH port-forwarding (`ssh -L 5001:127.0.0.1:5001 -L 8090:127.0.0.1:8090 user@<VPS_IP>`) or Tailscale.
4. **If Using Coolify Instead of Dockge (on 8 GB `m1a.large` / KVM 2):**
   - Deploy `ai-trading` as a Docker Compose stack (`docker-compose.prod.yml`) with **zero-downtime rolling overlap disabled** for `engine` so the PostgreSQL advisory leader-lock (`0x41495452`) never collides during redeploys.
   - Cap memory (`mem_limit`) on non-trading Node apps and avoid heavy builds during NSE hours (`09:10–15:35 IST`).
5. **If Self-Hosting OpenBot:**
   - Run only the OpenBot orchestrator using an external LLM API (Gemini / OpenAI / Groq). **Never run local LLM weights** on the trading VPS.
   - Authenticate OpenBot with a dedicated **`DEMO`** read-only account — never `SUPER_ADMIN` and never mount `ai-trading`'s `.env`.

---

## 6. Monitoring, Alerts & Secret Hygiene (Take vs. Skip)

### What to Take (< 80 MB Total Overhead)

| Item | Where | RAM | Purpose |
|---|---|---|---|
| **Host Disk/RAM + `HOST_DISK_PRESSURE` Alert** | `apps/api` + `apps/engine` + `/bot` | **0 MB** | Sends deduplicated Telegram/webhook alerts via `AlertingService` at **Disk > 80%** / **RAM > 85%** and surfaces host storage/memory on `/bot`. Keep public `/health` minimal (`status`, `db`); expose detailed host metrics only on authenticated `GET /api/engine/health`. |
| **Beszel** | VPS (`127.0.0.1:8090`) | **~45 MB** | Per-container Docker CPU/RAM/Disk history + container-down alerts. |
| **Dockge** | VPS (`127.0.0.1:5001`) | **~35 MB** | Clean Compose web UI to manage/restart/tail logs for the 4–5 Node/Bun stacks. |
| **External Uptime Probe** *(UptimeRobot / Healthchecks.io)* | External SaaS (Free) | **0 MB** | Pings `https://api.charan-cvs.dev/health` from outside the VPS so full-host/network outages still alert Telegram. |
| **`direnv` (local) + `chmod 600 .env` / `sops + age` (VPS)** | Shell / Deploy | **0 MB** | Clean per-directory env loading locally and encrypted/locked-down `.env` on the VPS; feeds `preflight-check.ts` directly. |

### What to Skip on a Single VPS

| Item | Why Skip |
|---|---|
| **OpenShip** | Coolify/Dokploy-style PaaS clone, not a shell env manager; duplicates Docker Compose + Caddy + `preflight-check.ts`. |
| **Self-Hosted Uptime Kuma** *(~100 MB)* | If the VPS goes down, a monitor hosted on the same VPS goes down with it; free external probes are better and cost 0 MB. |
| **Grafana + Prometheus + Loki** *(~1 GB)* | Unnecessary ~25% RAM overhead on a 4 GB VPS when Beszel + Dockge already cover metrics and logs. |
| **Infisical / HashiCorp Vault** | Extra database/container to maintain; `chmod 600 .env` (or `sops + age`) + Neon `ENCRYPTION_MASTER_KEY` is simpler and safer. |

---

## 7. Planned Repo Additions (Next)

- **Host Health & Pressure Alerts:** Collect host disk %, free RAM %, and load average in `apps/engine` / `apps/api`, emit deduplicated `HOST_DISK_PRESSURE` (>80%) and `HOST_MEMORY_PRESSURE` (>85%) alerts via `AlertingService`, and display a Host Storage & Memory card inside [BotControlPage.tsx](../../apps/web/src/pages/BotControlPage.tsx).
- **Bootstrap Bundle (`infra/`):** Optional `Caddyfile`, `dockge` + `beszel` compose, and VPS setup script once your Excloud/Hostinger VM is provisioned.
