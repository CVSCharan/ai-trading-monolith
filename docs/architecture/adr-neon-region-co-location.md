# ADR-003: Neon PostgreSQL Region Co-Location vs Application Caching (Sprint 30-B.3)

> **Status:** `PROPOSED` (Read-Only Feasibility Complete; NO production migration executed)
> **Author:** Principal Systems Architect & Database Performance Engineer
> **Date:** `2026-12-29`

---

## 1. Context & Measured Evidence

- **Oracle VPS (`ai-trader` / `129.225.122.202`):** Verified via OCI Instance Metadata (`ap-hyderabad-1`, `regionKey: HYD`, India).
- **Current Neon PostgreSQL Project:** `ep-odd-sunset-bd6bh243-pooler.c-8.us-east-2.aws.neon.tech` (**`aws-us-east-2` Ohio, USA**), PgBouncer pooler, `DATABASE_POOL_SIZE=10`.
- **Measured Network RTT from Oracle VPS (`ap-hyderabad-1`):**
  - **To Neon `aws-us-east-2` (`c-8.us-east-2.aws.neon.tech:5432`):** **`214.5–300.4 ms`** (cold `488.1 ms`, `~235 ms` steady-state per sequential DB round-trip).
  - **To Neon `aws-ap-southeast-1` (`c-5.ap-southeast-1.aws.neon.tech:5432`):** **`50.2–51.7 ms`** (cold `348.2 ms` — **~4.5× lower steady-state RTT**).
- **Source DB Inventory (`square-term-39311899`):** `PostgreSQL 18.7`, **`12 MB`** total size, **`34`** user tables (`market_news` 513 rows, `ai_market_briefs` 74 rows, `verification` 72 rows, `paper_trades` 20 rows); org has `9/10` Neon Free projects used (`1` free slot available).
- **Neon Supported Regions (`Neon.list_regions`):** `aws-us-east-1`, `aws-us-east-2`, `aws-us-west-2`, `azure-eastus2`, `azure-westus3`, `aws-eu-central-1`, `aws-eu-west-2`, `azure-gwc`, **`aws-ap-southeast-1` (Singapore)**, `aws-ap-southeast-2` (Sydney), `aws-sa-east-1` (São Paulo). *(India `ap-south-1` is not available on Neon.)*

---

## 2. Options Compared

| Option | Topology | Expected Authenticated `p95` (VPS-local) | Cost | Migration & Operational Risk |
|---|---|---|---|---|
| **A. Existing `us-east-2` + Query Consolidation Only** | `HYD` → `us-east-2` (`~235 ms`/RTT), `1–2` DB calls | `~260–500 ms` (tight/borderline for `2` RTTs) | `₹0/mo` | **Low** (code-only, zero DB downtime) |
| **B. Existing `us-east-2` + Auth Fast-Path + Safe Read Caching** | `HYD` → `us-east-2` + 15s read-only session cache | `<5 ms` (in-memory), `~250–300 ms` (`1` DB call) | `₹0/mo` | **Low-Medium** (in-process cache invalidation; DB mutations still pay `~235 ms`/RTT) |
| **C. Closer Neon Region (`aws-ap-southeast-1` Singapore) + Optimized Queries** | `HYD` → `ap-southeast-1` (`~58 ms`/RTT) + `1–2` DB calls | **`~70–140 ms`** (even on uncached DB writes & privileged routes!) | **`₹0/mo`** (Neon Free supports `aws-ap-southeast-1`) | **Medium** (requires planned maintenance window, `pg_dump`/`pg_restore`, engine pause for `0x41495452` lock release, DNS/env cutover) |
| **D. Self-Hosted Postgres on Current VPS / Paid Managed DB** | Local Postgres on `952 MiB` RAM VPS or paid RDS | `<5 ms` (local) | `₹0` (high OOM risk) or `>₹1,200/mo` | **High** (952 MiB RAM cannot safely run Postgres + API + Engine + Caddy without OOM risk) |

---

## 3. Recommendation

1. **Immediate (Sprint 30-B/D):** Ship **Option B** (hardened `authPlugin` fast-path + safe read-only session cache bypassing all mutations and privileged routes) once S29-F baseline and security/dependency gates pass. Cost: **`₹0/mo`**.
2. **Next Planned Maintenance Window (Sprint 30-E / Post-S29-F):** Execute **Option C** — create a new Neon Free project in **`aws-ap-southeast-1` (Singapore)**, migrate schema + data via `pg_dump`/`pg_restore` with `ai-trader-engine` gracefully stopped (`LeaderLockService` released), verify row counts & integrity, and switch `DATABASE_URL` in `.env.api` / `.env.engine` (retaining `us-east-2` project as cold rollback snapshot).
3. **Reject Option D:** Do not self-host PostgreSQL on the `952 MiB` VPS or introduce paid Redis/RDS.
