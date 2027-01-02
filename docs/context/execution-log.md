# Execution Log

Append-only chronological log of significant engineering, release, and governance milestones.

| Date (IST) | Milestone / Event | Commit / Ref | Summary |
|---|---|---|---|
| 2026-12 | S1 Security Hardening & CI Gates | `5604f8d` (PR #31, #32) | Enforced CORS allowlist, RBAC, CSP headers, and 8 mandatory CI checks. |
| 2026-12 | S2 Durable Order Intents & Reconciliation | `edc8bc8` (PR #35–#38) | Implemented durable order intents, state machine, reconciliation, and financial integrity checks behind disabled feature flags. |
| 2026-12 | Option B VPS Cutover | `93df24c` (PR #48), `fa64adf` (PR #49) | Deployed API + Caddy HTTPS on Oracle VPS (`129.225.122.202`) after Render free allowance exhaustion (`503`). |
| 2026-12 | Release A + Release C (Singapore DB) + Release B (PR #50) | `35c31fc`, `1324462`, `3fc8df6` (PR #55) | Migrated DB to Neon Singapore (`aged-lab-59772570`, `p95=49.09 ms`), deployed Release B API (`p95 <= 234 ms`), verified `69/69` post-cutover checks. |
| 2026-12-31 | Documentation Governance & CI Validator | `bcbbf5d` (PR #56) | Added `AGENTS.md`, canonical `docs/*` layers, `scripts/validate-docs.ts`, and CI enforcement in `install-and-typecheck`. |
| 2026-12-31 | Post-Release Reconciliation, Validator Hardening & Issue #51 Triage | `bc3729d` (PR #57) | Reconciled `CLAUDE.md`/`AGENTS.md` and production state, added validator regression tests (`scripts/validate-docs.test.ts`), verified paced auth (`15/15` `HTTP 200`), and triaged `bun audit` lockfile paths (`zod@4.6.7` in `api`/`engine`). |
| 2026-12-31 | VPS Access Recovery, S29-F Soak Export, 200-Req Auth Benchmark & Issue #51 Audit | `docs/s29f-evidence-issue51-audit` | Recovered `ssh ai-trader`, verified `ai-trader-monitor.service` active, exported `s29f_post_release_b_soak.jsonl` (`116/116` post-Release-B samples), ran 200-req paced auth (`176/200` `200`, `24 x 429`, `0` 5xx, `p95=385.4 ms`), added `docs/releases.json` manifest + 6th validator test, and recorded advisory-by-advisory `docs/audits/issue-51-assessment.md`. |
| 2027-01-02 | PR #59 merged (ws/js-yaml remediation) + S30-09 CI qualification audit & workflow proposal | `cfe7594` (PR #59); PR #60 (`docs/s30-09-ci-qualification`) | Merged PR #59 (`cfe7594`) with `10/10` CI + post-merge CI #281 + image publish #19 SUCCESS (Issue #51 dep remediation). Completed S30-09.01 capability audit (`docs/audits/s30-09/README.md`). Opened PR #60 with `.github/workflows/container-qualify.yml` (build no-push, id/digest capture, dep inventory, free Trivy scan, isolated smoke) + extended `scripts/smoke-test.ts` (WS, `/api-docs`, engine `/ready`, single-leader fail-fast) — `10/10` CI PASS, `MERGEABLE` `CLEAN`. Production deployment remains `HOLD`; live trading `NO-GO`; `docs/releases.json` deployed values unchanged. |
