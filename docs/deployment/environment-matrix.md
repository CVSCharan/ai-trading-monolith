# Environment Matrix

**Last Updated:** 2026-12-31 03:08 IST

| Component | Provider / Region | Identifier / Endpoint | Runtime / Image | Safety Flags & Notes |
|---|---|---|---|---|
| **Web Frontend** | Vercel Free | `https://ai-trader.charan-cvs.dev` (`dpl_8jPQbza1wbdDcngmdmRw9WXc6L33`) | Vite + React (`apps/web`, `3fc8df6`) | Points to `https://ai-trader-api.charan-cvs.dev` |
| **API Server** | Oracle Always Free VPS (Hyderabad, `952 MiB` RAM) | `https://ai-trader-api.charan-cvs.dev` (`129.225.122.202`) | `ghcr.io/cvscharan/ai-trader-api@sha256:999b9382413e87a38b98a77e54985ae7504e23cbbf78f5b79198faaabceeee8d` (`1324462`) | `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false`; app rollback: Release A `35c31fc` (`sha256:f81ee6c2c...`) |
| **Reverse Proxy** | Oracle Always Free VPS | Ports `80`, `443` (Hostinger DNS `A` record) | `caddy:2.8-alpine@sha256:af32e97399febea808609119bb21544d0265c58a02836576e32a2d082c262c17` | Auto-TLS via Let's Encrypt |
| **Trading Engine** | Oracle Always Free VPS | Internal (`{"ready":true,"leader":true,"hostId":"engine-1"}`) | `ghcr.io/cvscharan/ai-trader-engine@sha256:52fec4c58a3cf511fc7b63cb03daba6c6980b86b3044115b0a700fd1889b5166` (`1d8d547`) | Standalone leader preserved; paper mode only |
| **Primary Database** | Neon Free (`free_v3`, `aws-ap-southeast-1` Singapore) | Project `aged-lab-59772570` (`Groww-AI-Trading-SG-Rehearsal`) | PostgreSQL 18 | Authoritative DB (`SELECT 1 p95=49.09 ms`, `34` tables verified) |
| **Cold Recovery DB** | Neon Free (`us-east-2` Ohio) | Project `square-term-39311899` | PostgreSQL 18.7 | Retained cold recovery source + `ohio_pre_sg_cutover.dump` (`244,519 B`, `PGDMP`, `sha256=c088349c...`; reconcile SG writes before rollback) |
| **Legacy API (Suspended)** | Render Free | `ai-trader-api-jpl9.onrender.com` | `HTTP 503` UNAVAILABLE | Free allowance exhausted; retired from active path |
| **Automation (n8n)** | Altare Free Node.js Sandbox | `us-pdx02.altare.global:25945` | n8n `1.76.1` | Market-hours keep-alive & RSS webhook ingestion |
