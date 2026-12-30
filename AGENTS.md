# AGENTS.md — AI Trader Engineering & Governance Instructions

> **Role:** Authoritative entry point for AI agents and engineers working in `groww-ai-trading-monolith`.
> **Code Rules:** See [CLAUDE.md](./CLAUDE.md) for package-level TypeScript, IST timezone (`Asia/Kolkata`), and `strategy-core` invariants.

---

## 1. Mandatory 7-Step Context Retrieval Sequence

Every new session MUST execute these steps before proposing or making changes:

1. **Read `AGENTS.md`** (this file) — safety invariants, governance, and Definition of Done.
2. **Read [docs/CONTEXT.md](./docs/CONTEXT.md)** — product goals, architecture, DB/broker boundaries, and deployment topology.
3. **Read [docs/PROJECT_STATUS.md](./docs/PROJECT_STATUS.md)** — verified production versions, digests, deployment IDs, and active gates.
4. **Read [docs/planning/current-sprint.md](./docs/planning/current-sprint.md)** — active sprint tasks, statuses, owners, and blockers.
5. **Read [docs/context/latest-handoff.md](./docs/context/latest-handoff.md)** — exact checkpoint and next-session starting point.
6. **Verify Git & GitHub state** — `git status -sb`, `git log -n 5 --oneline`, open PRs/issues (`gh pr list`, `gh issue list`).
7. **Load only targeted source files** relevant to the assigned task — avoid full-repo exploration.

---

## 2. Non-Negotiable Safety Invariants

- **`ENABLE_LIVE_TRADING=false`** and **`USE_DURABLE_ORDER_INTENTS=false`** unless explicitly authorized by an owner release gate. **Live trading is NO-GO.**
- **Single-Leader Execution:** Only one `ai-trader-engine` instance may hold `pg_advisory_lock(0x41495452)` at any time. Never start a second engine against the active or failover database.
- **No Destructive DB Operations / Unapproved Paid Infra:** Zero `DROP`/`TRUNCATE`, zero paid cloud upgrades, and retain Ohio (`square-term-39311899`) + Render config untouched unless explicitly authorized to retire.
- **Protected PR Workflow:** Branch from `main`, pass all required CI checks (`bun run validate:docs`, `typecheck`, `lint`, `test`, `build`, `Postgres Integration`, `Authenticated Playwright`, `Secret Scan`, `Dependency Audit`), and never bypass branch protections.
- **Documentation Security:** Never commit `.env*`, connection strings, API keys, JWT secrets, session tokens, or unredacted PII/account dumps.

---

## 3. Standard Task Statuses & Definition of Done

Use only: `BACKLOG`, `READY`, `IN_PROGRESS`, `BLOCKED`, `IN_REVIEW`, `VERIFIED`, `DONE`.

A task is **`DONE`** only when:
1. Code/config is implemented, tested, and merged via protected PR.
2. Required runtime/production verification (if applicable) is recorded with evidence.
3. [docs/PROJECT_STATUS.md](./docs/PROJECT_STATUS.md), [docs/planning/current-sprint.md](./docs/planning/current-sprint.md), and [docs/context/latest-handoff.md](./docs/context/latest-handoff.md) are updated.
4. `bun run validate:docs` passes with `0` errors.
