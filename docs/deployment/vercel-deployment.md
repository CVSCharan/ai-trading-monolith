# Vercel Deployment & Production Hybrid Architecture Guide

> **Authoritative Reference:** FinTech Cloud Deployment & Monorepo Configuration (`ai-trading-monolith`)  
> **Role:** Principal Cloud Architect & Indian Capital Markets Platform Engineer

---

## 1. Executive Summary & Architecture Analysis

When deploying an algorithmic trading platform for Indian markets (NSE / BSE / MCX), **deploying the entire monolith directly onto Vercel is an anti-pattern**.

The system must be deployed using the **FinTech Hybrid Topology**:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        VERCEL EDGE NETWORK                             │
│                                                                        │
│   Web Terminal Frontend (apps/web)                                     │
│   • React 18 + Vite SPA                                                │
│   • Hosted on Vercel Global Edge CDN (100% uptime, <15ms TTFB)         │
│   • Automatic Git branch preview deployments (*.vercel.app)            │
└───────────────────┬────────────────────────────────┬───────────────────┘
                    │ HTTPS API Requests             │ WSS WebSockets
                    ▼                                ▼
┌────────────────────────────────────────────────────────────────────────┐
│             PERSISTENT CLOUD HOST (Railway / Render / VPS)             │
│                                                                        │
│   1. Control Plane API (apps/api) [Port 3000]                          │
│      • Better Auth, Passkeys (WebAuthn), TOTP 2FA                      │
│      • Persistent WebSockets (wsPlugin & wsManager)                    │
│      • Continuous Engine Heartbeat Watchdog & Circuit Breaker          │
│      • Background News Scheduler & Backtest Workers                    │
│                                                                        │
│   2. Execution Engine (apps/engine) [Port 3001]                        │
│      • Persistent Static Public IP (Mandated by NSE INSP77559)         │
│      • Single-Leader Advisory Lock (`0x41495452`)                      │
│      • Live Broker WebSockets (Groww & Upstox ticks)                   │
│      • Real-time bar aggregation (5m/15m/30m) & 9/21 EMA execution     │
│      • Mandatory 15:00 IST Square-Off Runner                           │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ SQL Connection Pool
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                       NEON SERVERLESS POSTGRESQL                       │
│                                                                        │
│   • Transactional Database & Durable State                             │
│   • Immutable Audit Logs (`audit_logs`)                                │
│   • Engine Commands (`engine_commands`) & Positions (`live_positions`) │
│   • Inter-process PostgreSQL `LISTEN/NOTIFY trading_events`            │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Why the Components are Split

| Component | Target Platform | Why Vercel Works / Fails |
|---|---|---|
| **`apps/web`** (Terminal UI) | **Vercel** ✅ | **Perfect Fit:** Pure static React + Vite SPA. Bundled assets distribute globally across Vercel’s Anycast Edge Network with sub-millisecond asset delivery. |
| **`apps/api`** (Control Plane) | **Persistent Host / Container** (or Vercel with limitations) | **Limitations on Vercel Serverless:**<br>1. **No Persistent WebSockets:** Vercel Functions are request-response; long-lived WebSocket connections (`/api/market/ws`) are terminated.<br>2. **Worker Freezing:** Background timers (`engineWatchdog.start()`, `startNewsScheduler()`) pause when serverless lambdas go idle. |
| **`apps/engine`** (Execution Engine) | **Dedicated VPS / Static-IP Host** ❌ (Never Vercel) | **Strictly Incompatible with Vercel:**<br>1. **NSE Static IP Mandate:** SEBI & NSE Circular INSP77559 strictly require order execution APIs to originate from pre-registered Static IPs. Vercel utilizes dynamically rotating AWS Lambda egress IPs.<br>2. **Continuous Tick Ingestion:** The engine must maintain uninterrupted 6-hour WebSocket connections to market data feeds throughout 09:15–15:30 IST. |

---

## 3. Step-by-Step: Deploying `apps/web` on Vercel

### Step 1: Import Project in Vercel
1. Log into your [Vercel Dashboard](https://vercel.com).
2. Click **Add New...** $\rightarrow$ **Project**.
3. Select your GitHub repository: `CVSCharan/ai-trading-monolith`.

### Step 2: Configure Project Settings
In the **Configure Project** screen:

| Setting | Value | Notes |
|---|---|---|
| **Framework Preset** | `Vite` | Vercel will auto-detect Vite |
| **Root Directory** | `./` (or `apps/web`) | Leaving at `./` allows Turborepo workspace caching |
| **Build Command** | `bun run build:web` | Uses the Turborepo filter script |
| **Output Directory** | `apps/web/dist` | (or `dist` if Root Directory is set to `apps/web`) |
| **Install Command** | `bun install` | Vercel natively supports Bun |

### Step 3: Set Environment Variables on Vercel
Add the following in **Environment Variables**:

```ini
# URL where your apps/api backend is accessible (e.g., Render, Railway, or VPS domain)
VITE_API_URL=https://api.yourdomain.com

# Optional explicit WebSocket URL (if omitted, apps/web automatically converts VITE_API_URL https:// to wss://)
VITE_WS_URL=wss://api.yourdomain.com
```

### Step 4: Deploy
Click **Deploy**. Vercel will:
1. Run `bun install`.
2. Execute `bun run build:web` (`turbo run build --filter=@groww-trading/web`).
3. Deploy the bundled SPA to `https://<your-project>.vercel.app`.

---

## 4. Configuring Backend CORS & Cookies

To allow `apps/web` on Vercel to communicate seamlessly with your deployed `apps/api`:

### 1. In `apps/api` Environment:
Set `FRONTEND_URL` on your backend server:
```ini
FRONTEND_URL=https://<your-project>.vercel.app
```
*Note: Our backend CORS policy automatically accepts any `*.vercel.app` preview URL, so pull request preview branches work out-of-the-box without manual configuration.*

### 2. Cookie Security Across Domains:
When `apps/web` runs on Vercel and `apps/api` runs on a custom domain:
- Better Auth automatically signs `better-auth.session_token` with `SameSite=Lax; HttpOnly; Secure`.
- In `apps/web/src/lib/api.ts`, all API requests automatically include `credentials: 'include'` and the `X-Device-Id` header.

---

## 5. Summary Checklist Before Going Live

- [ ] **Frontend Deployed:** `apps/web` running on Vercel with clean build.
- [ ] **Backend Deployed:** `apps/api` running on a persistent host with `FRONTEND_URL` pointing to Vercel.
- [ ] **Engine Armed:** `apps/engine` running on a Static-IP host with `ENABLE_LEADER_LOCK=true`.
- [ ] **Static IP Registered:** Registered public IP with Groww / Upstox developer portal.
- [ ] **Pre-Flight Check Passed:** Ran `bun run scripts/preflight-check.ts` with 100% green checks.
- [ ] **Circuit Breaker Verified:** Top banner displays and disengages when the engine starts.
