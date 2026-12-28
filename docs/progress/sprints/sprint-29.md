# Sprint 29 — Staged Option B VPS Deployment & Paper Operational Qualification

> **Baseline `main`:** `80d6f8ac8fd8059389c60048e7ff82a1b6689933` (CI `52335684762` + GHCR `52335684764` green)
> **Milestone:** #2 | **Issues:** [#44](https://github.com/CVSCharan/ai-trading-monolith/issues/44) (`S29-B/C`), [#45](https://github.com/CVSCharan/ai-trading-monolith/issues/45) (`S29-D/E/F`)
> **Safety Restrictions:** `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false`; NO production DB migrations, NO Render retirement, NO paid infra changes, NO live broker orders.

## Workstreams & Task Register

| Workstream | Responsible Role | Deliverable | Status |
|---|---|---|---|
| **S29-A** | Release Manager | PR #42 (`6121d1b`) & PR #43 (`80d6f8a`) merged; immutable Engine (`sha256:7e425446...`) & API (`sha256:1283706e...`) GHCR digests verified on VPS | `DONE` |
| **S29-B** | Infrastructure Engineer | OCI (`~/.oci/config` missing `user` OCID), firewall (`/etc/iptables/rules.v4` has early `REJECT`; UFW has `22/80/443`), Compose YAML validated | `BLOCKED` (Issue #44) |
| **S29-C** | DevSecOps Engineer | `ai-trader-api.charan-cvs.dev` DNS A record unset; Vercel CLI absent; TLS pending DNS | `BLOCKED` (Issue #44) |
| **S29-D / E** | Trading / SRE | Staged Option B cutover, 60m soak & 24h observation (>=20% RAM headroom, 0 OOMs) | `LOCKED` (Issue #45) |
| **S29-F** | QA Engineer | 5-trading-session paper/shadow qualification (`0/5`) | `LOCKED` (Issue #45) |
| **S29-G** | Technical Lead | Docs, runbooks, ECC reference (`88e768f`), governance report | `IN_REVIEW` |

## Five-Session Paper/Shadow Observation Tracker (`0/5` — Locked)
- [ ] **Session 1:** Baseline execution & ledger consistency
- [ ] **Session 2:** Full-session reconciliation & market data freshness
- [ ] **Session 3:** Restart, recovery & replay verification
- [ ] **Session 4:** Operational stability & resource monitoring
- [ ] **Session 5:** Final reconciliation & acceptance report
