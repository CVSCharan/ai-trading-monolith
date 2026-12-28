# AI Trader — Current Status & Context Retrieval

- **Project Purpose:** Automated Indian options trading platform (NIFTY/BANKNIFTY) with Paper-first execution (`apps/engine`), Elysia API (`apps/api`), React frontend (`apps/web`), and shared strategy/domain packages (`packages/shared`, `packages/strategy-core`).
- **Release Baseline:** `main` @ `6121d1b9c025258021e47e599d932c3da488fcc1` (Sprint 28 PR #42 merged).
- **Active Sprint:** Sprint 29 (`S29-A..S29-G` — Option B staged deployment & paper operational qualification).
- **Corrected VPS Capacity (`952 MiB` RAM):** ~`427 MiB` host + `58.2 MiB` engine (already in `484 MiB` used) + `134.9 MiB` API + ~`40 MiB` Caddy = ~`292 MiB` (~`31%`) estimated headroom (`CONDITIONAL GO` paper-only; keep heavy backtests/AI off VPS).
- **Mandatory Safety Restrictions:** `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false`; no prod DB migrations, no paid infra changes, no live broker orders.
- **Open Blockers:** OCI `user` OCID missing in `~/.oci/config`, `ai-trader-api.charan-cvs.dev` DNS A record (`129.225.122.202`) not set, `vercel` CLI not installed — awaiting manual OCI/DNS/Vercel steps before Option B cutover & 60m soak + 5-session observation (`0/5`).
