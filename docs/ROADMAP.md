# AI Trader — Product & Engineering Roadmap

> **Current Phase:** Operational Reliability & Paper Qualification (**Sprint 29 / 30**)
> **Cost Target:** `₹0/month` (Free-tier infrastructure only)

---

## Phase Overview

| Phase / Sprint | Focus | Status | Key Outcome |
|---|---|---|---|
| **Phase 1 (Sprints 1–21)** | Core terminal, paper trading, Groww/Upstox clients, UX simplification | `DONE` | Full-stack monorepo, Cold-start wake gate, Groww-style UX |
| **Sprint 22–28 (S1 & S2)** | Security hardening (CORS/CSP/Webhooks/RBAC) & Trading Integrity (Order Intents, Reconciliation, Atomic Ledger) | `DONE` | `10/10` CI branch protection, deterministic fault injection |
| **Sprint 29 (Option B & S29-F)** | Oracle Hyderabad VPS cutover, Caddy TLS, 24h monitoring, 5 paper-trading sessions | `IN_PROGRESS` (`9/11`) | VPS live, 25h baseline + 68m SG soak passed; `0/5` market sessions pending |
| **Sprint 30 (S30-S / M / P)** | Dependency security (Release A), Singapore Neon migration (Release C), API auth cache (Release B) | `VERIFIED` | All 4 critical endpoints `p95 <= 234.0 ms` (`< 500 ms` target met) |
| **Sprint 31 (Planned)** | Live-trading readiness, CSP enforcement (`Report-Only` → enforce), capacity & engine parity | `BACKLOG` | Pre-requisite for any future live-trading consideration |
