# Sprint 29 — Staged Option B VPS Deployment & Paper Operational Qualification

> **Repo `main`:** `a37eab7a731b9f634a6f7061b5f052f955312756` | **Qualified App Release:** `80d6f8ac8fd8059389c60048e7ff82a1b6689933`
> **Milestone:** #2 | **Issues:** [#44](https://github.com/CVSCharan/ai-trading-monolith/issues/44) (`S29-B/C`), [#45](https://github.com/CVSCharan/ai-trading-monolith/issues/45) (`S29-D/E/F`)
> **Safety Restrictions:** `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false`; NO production DB migrations, NO Render retirement, NO paid infra changes, NO live broker orders.

## Workstreams & Task Register

| Task ID | Role | Dependencies | Acceptance Criteria / Evidence | Status |
|---|---|---|---|---|
| **S29-A1** | Release Engineer | CI | PR #46 merged (`a37eab7`, `CI` `52342276201`); qualified app release `80d6f8a` (`CI` `52335684762`, `Publish` `52335684764`) | `DONE` |
| **S29-A2** | DevOps | GHCR | Both `80d6f8a` digests pulled & inspected on VPS (`amd64`, disk `9.5G`/`45G` 22%); `docker compose config -q` passed with fixture env | `DONE` (Fixture) |
| **S29-B1** | Infra Owner | Owner Access | OCI VCN `80/443` stateful ingress for `129.225.122.202` | `DONE` |
| **S29-B2** | Security / SRE | Network Access | Backup active & `/etc/iptables/rules.v4`, add `80/443` before `REJECT` without flushing `ufw-*`/`DOCKER*` chains, rollback timer canceled | `DONE` |
| **S29-B3** | DevOps | OCI & DNS | `ai-trader-api.charan-cvs.dev` A record → `129.225.122.202`, Caddy TLS & `/health` check | `DONE` |
| **S29-C1** | DevOps | Preflight | Stage `.env.api`, validate `docker compose config -q`, deploy API + Caddy (`caddy@sha256:af32e97399febea808609119bb21544d0265c58a02836576e32a2d082c262c17` pinned) | `DONE` |
| **S29-C2** | Backend Eng | Deploy Plan | Preserve healthy standalone `1d8d547` engine (`LeaderLockService` `leader:true`); Render confirmed suspended (HTTP 503 `x-render-routing: suspend`) | `DONE` |
| **S29-D** | SRE / QA | `S29-C1/C2` | 60-sample soak (`3546.3s`, `60/60` `/health` 200, `p95=404.9ms`, `min 27.6%`/`avg 43.3%` RAM headroom, `0` OOMs/restarts); evidence in `docs/audits/s29-d/` | `CONDITIONAL_PASS` |
| **S29-E.0–E.2** | Release / QA | `S29-D` | Evidence preservation, Caddy digest pinning, negative RBAC/CORS/WS checks, `vercel.json` CSP update, isolated Vercel Preview E2E (`ai-trading-370oay57x`) | `DONE` |
| **S29-E.3–E.4** | Release / SRE | Preview PASS | PR #48 (`93df24c`, `10/10` CI), Vercel Prod `dpl_JCJ79zdv8Y2EX3GERFYwRg5g2xFP`; `3606.1s` soak (`33/33` connected, `28` client-sleep missed) | `CONDITIONAL_PASS` |
| **S29-F.0** | Release Eng | `S29-E.4` | Preserve S29-E soak script, JSONL, Playwright E2E, and honest summary in `docs/audits/s29-e/` | `DONE` |
| **S29-F.1** | SRE / DevOps | `S29-E.3` | Rollback & DR runbook in `docs/deployment/vps-runbook.md` (Render marked `UNAVAILABLE` 503; RTO/RPO & `0x41495452` fencing) | `DONE` |
| **S29-F.2** | SRE | `S29-F.1` | Pre-Release-A 25h soak (`1,506/1,506`, `p95=293.0ms`) + Post-Release-C 60m Singapore soak (`69/69`, `p95=116.6ms`) in `docs/audits/s29-f/`; post-Release-B 24h soak continuing | `IN_PROGRESS` |
| **S29-F.3** | Trading QA | `S29-F.2` | 5 qualifying paper-trading market sessions (`0/5` — awaits 5 live exchange sessions) | `PENDING` |
| **S29-F.4** | Security Eng | `S29-E.1` | CSRF (`403` missing/evil Origin), `/api/csp-report` (`204`), `SameSite=None; Secure; HttpOnly`, negative RBAC, WS auth, `bun audit` (11 advisories) | `DONE` |
| **S29-G** | Release Lead | All Evidence | ECC audit (`88e768f`: `SECRET_SCAN_CLEAN`, flags verified) & final Sprint 29 closure | `IN_REVIEW` |

## Sprint 29 Closure Checklist (`9/11` Complete)
- [x] Production frontend cutover (`dpl_8jPQbza1wbdDcngmdmRw9WXc6L33`)
- [x] Caddy digest pinning (`sha256:af32e973...`)
- [x] Authenticated browser regression (`ai-trader.charan-cvs.dev`)
- [x] WebSocket and negative RBAC verification
- [x] Preserve S29-E audit evidence (`docs/audits/s29-e/`)
- [x] Establish functional rollback and recovery runbook (`docs/deployment/vps-runbook.md`)
- [x] Close security verification gaps (Release A `35c31fc` deployed, CSRF, `/api/csp-report`, Issue #51 remaining dev/engine triage)
- [x] Complete uninterrupted 60-minute observation (`69/69` post-Release-C Singapore soak + `1,506/1,506` pre-Release-A 25h soak)
- [x] Complete 24-hour extended monitoring (`1,506/1,506` pre-Release-A baseline; post-Release-B 24h observation continuing)
- [ ] Complete five paper-trading market sessions (`0/5` against final Release C + Release B runtime)
- [ ] Final Sprint 29 owner acceptance

## Five-Session Paper/Shadow Observation Tracker (`0/5` — Locked)
- [ ] **Session 1:** Baseline execution & ledger consistency
- [ ] **Session 2:** Full-session reconciliation & market data freshness
- [ ] **Session 3:** Restart, recovery & replay verification
- [ ] **Session 4:** Operational stability & resource monitoring
- [ ] **Session 5:** Final reconciliation & acceptance report
