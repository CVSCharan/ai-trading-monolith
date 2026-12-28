# Sprint 29 — Staged Option B VPS Deployment & Paper Operational Qualification

> **Baseline `main`:** `6121d1b` (Sprint 28 PR #42 merged)
> **Safety Restrictions:** `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false`; NO production DB migrations, NO paid infra changes, NO live broker orders.

## Workstreams & Task Register

| Workstream | Responsible Role | Deliverable | Status |
|---|---|---|---|
| **S29-A** | Release Manager | PR #42 closure (`6121d1b`), `publish-api` GHCR workflow, immutable API & Engine digests | `IN_PROGRESS` |
| **S29-B** | Infrastructure Engineer | Option B staged VPS deployment (`deploy/vps/docker-compose.yml`, `Caddyfile`) after preflight | `PENDING` |
| **S29-C** | DevSecOps Engineer | Scoped OCI + `iptables` `80/443` ingress, `ai-trader-api.charan-cvs.dev` DNS/TLS, private `/metrics` | `IN_PROGRESS` |
| **S29-D** | Trading Systems Engineer | Runtime verification of `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false`, single leader | `PENDING` |
| **S29-E** | SRE | 60-minute soak test + 24h observation + rollback readiness | `PENDING` |
| **S29-F** | QA Engineer | 5-trading-session paper/shadow qualification (`0/5`, locked until soak + deployment pass) | `LOCKED` |
| **S29-G** | Technical Lead | Canonical docs (`README.md`, `current-status.md`, `sprint-28.md`, `sprint-29.md`), ECC audit & report | `IN_PROGRESS` |

## Corrected VPS Capacity Accounting (`952 MiB` Physical RAM)
- **Measured VPS Host + OS (excluding replaced engine):** ~`427 MiB`
- **Measured Engine (`ai-trader-engine` on VPS):** `58.2 MiB` (already counted in current `484 MiB` used; replacing engine does not double-count it)
- **Locally Measured API (`apps/api` RSS):** `132.6–134.9 MiB`
- **Estimated Caddy Proxy:** ~`40 MiB`
- **Estimated Remaining Physical Headroom:** ~`292 MiB` (~`31%`, conditional paper-only; keep heavy backtesting/AI inference off this VPS).

## Five-Session Paper/Shadow Observation Tracker (`0/5` — Locked)
- [ ] **Session 1:** Baseline execution & ledger consistency
- [ ] **Session 2:** Full-session reconciliation & market data freshness
- [ ] **Session 3:** Restart, recovery & replay verification
- [ ] **Session 4:** Operational stability & resource monitoring
- [ ] **Session 5:** Final reconciliation & acceptance report
