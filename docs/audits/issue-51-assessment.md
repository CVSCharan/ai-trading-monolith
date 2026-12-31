# Issue #51 — Dependency Security Audit: Advisory-by-Advisory Assessment

> **Assessed:** 2026-12-31 (IST) against `main` (`bc3729d`) and deployed container images on `129.225.122.202`
> **Scope:** All `bun audit` findings plus the deployed-engine/API image claim verification ordered by the owner.
> **Method:** Actual pinned CVSCharan/ECC methodology: dependency-path tracing, runtime vs dev/migration/CI exposure, exploit prerequisites, safe upgrade paths, regression risk, and deployed-image verification (not merely workspace lockfile).

---

## Summary: reconciling "7 vulnerabilities" vs "6 residual advisories"

`bun audit` on workspace lockfile reports **7 advisories** across **5 distinct packages** (`cross-spawn`, `minimatch`, `zod`, `esbuild`, `react-router-domain` residual). The previous report's "6 residual" excluded the **`zod` high** because the **application production dependency is already patched**. This assessment maps all advisories individually and verifies the deployed images.

**Bottom line:** **`1` advisory affects the deployed production API (`api-docs` → `@scalar/themes/@scalar/types/zod@3.25.76`) and is rated Accept-with-evidence (not blank-accept). `3` are dev/CI/build-only. `3` (react-router) are already patched in the lockfile.** No Critical advisory reaches production runtime code paths.

---

## Advisory-by-Advisory

### 1. `cross-spawn` — CRITICAL (`GHSA-ghv9-86vm-4v8m`) + 2 HIGH
- **Severity:** 1 Critical (`GHSA-ghv9-86vm-4v8m`), 2 High (`GHSA-m6qr-m48x-3xhh`, `GHSA-w3gc-668g-rf8f`)
- **Affected package / installed:** `cross-spawn@7.0.6` (lockfile line 670)
- **Dependency path:** `@groww-trading/web → eslint@8.57.1`
- **Affected range:** `>=7.0.0 <7.1.0`
- **Patched:** `7.0.7` / `8.0.0`
- **Exposure:** **Dev / CI / build-time only.** `eslint` runs locally and in CI (`bun run lint`); **not bundled into `apps/web` production runtime** (Vite only bundles imported module graph; `eslint` is never imported).
- **Exploit prerequisites:** Windows host executing batch files with attacker-controlled args; requires Windows runner. Project builds/tests run on Linux (CI `ubuntu-latest`, Oracle VPS alpine). **Not exploitable in this environment.**
- **Remediation options:** (a) `npm overrides` pin `cross-spawn@^8.0.0` (needs `eslint` compat check); (b) upgrade `eslint` 8 → 9/10 (authorized for isolated evaluation only). Option (a) is low-risk.
- **Regression risk:** Low (cross-spawn is a `eslint` transitive for `npm-run`/process spawn; ignored during runtime).

### 2. `minimatch` — 2 MODERATE (`GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4`)
- **Severity:** 2 Moderate
- **Affected package / installed:** `minimatch@3.1.5` (under `eslint`, line 890) and `minimatch@9.0.9` (under `@typescript-eslint/typescript-estree`, line 1170)
- **Dependency path:** `eslint` and `@typescript-eslint/parser|eslint-plugin`
- **Affected range:** `>=7.0.0 <11.0.1` (both installed versions are below `11.0.x`)
- **Patched:** `11.0.1+`
- **Exposure:** **Dev / CI / build-time only** (eslint glob matching).
- **Exploit prerequisites:** ReDoS via crafted glob patterns against a hostile input file set — CI only.
- **Remediation options:** `overrides` → `minimatch@^11.0.31` (requires `eslint`/`@typescript-eslint` compatibility; isolated test required).
- **Regression risk:** Low-Medium (glob-pattern API change between v3/v9/v11 requires re-verifying eslint-config glob behavior).

### 3. `zod` — HIGH (`GHSA-mrhx-c7xc-m3w5`) — TWO RESOLVED INSTANCES
- **Severity:** 1 High (memory exhaustion on oversized constrained collections)
- **Dependency paths:** (a) `apps/{api,engine,web,shared,strategy-core} → zod@4.6.7` (patched ✓); (b) `@elysiajs/swagger@1.3.1 → @scalar/themes@0.9.86 → @scalar/types@0.1.7 → zod@^3.23.8 → zod@3.25.76`
- **Installed:** `zod@4.6.7` (all 5 workspaces) and `zod@3.25.76` (transitive under Swagger UI theme types)
- **Patched:** `zod@4.6.6+` (all direct app deps are at `4.6.7`)
- **Exposure — verified in deployed API image (`sha256:999b9382413e...`):**
  - Container `node_modules` contains **both** `zod@4.6.7` and `zod@3.25.76` (`/app/node_modules/.bun/zod@4.6.7` and `zod@3.25.76`).
  - The **application runtime** (`apps/api/dist/index.js`, engines) resolves `zod@4.6.7` via workspace deps → **patched**.
  - The **`3.25.76` instance lives only inside `@scalar/themes` / `@scalar/types`** and is used for Swagger UI theme typing (`/api-docs`).
- **Exploit prerequisites:** Untrusted input validated by the vulnerable Zod instance through the **exposed `/api-docs`** route (Swagger UI). `/api-docs` is publicly reachable (`HTTP 200`).
- **Remediation options:**
  - (a) Upgrade `@elysiajs/swagger` (already `latest=1.3.1`) — no newer fixed release; the `zod^3` chain is upstream Scalar.
  - (b) `overrides` pin `@scalar/types@^0.37.0` (deps `zod@^4.6.7`), but this must be isolated-tested against the `swagger-zod.test.ts` regression guard (Release A protection).
  - (c) Restrict `/api-docs` (dev-only auth or Caddy block) to remove public exposure.
- **Regression risk:** Medium — directly armored by [apps/api/test/swagger-zod.test.ts](../../apps/api/test/swagger-zod.test.ts) (the `@scalar/types z.function().returns` crash guard from Release A).

### 4. `esbuild` — MODERATE (`GHSA-67mh-4wv8-2f99`)
- **Severity:** 1 Moderate
- **Affected package / installed:** `esbuild@0.18.20` under `drizzle-kit` (line 1166); root `esbuild@0.25.12`, `tsx/esbuild@0.28.2`
- **Dependency path:** `drizzle-kit`, `vite`, `tailwindcss` (dev server)
- **Affected range:** `<=0.24.2` (only the `0.18.20` `drizzle-kit` instance is affected; `0.25.12`/`0.28.2` are patched)
- **Patched:** `>0.24.2`
- **Exposure:** **Migration / dev-build only** (`drizzle-kit`, `vite`). Not in production API/engine image runtime path.
- **Exploit prerequisites:** Active dev-server usage on a network-reachable port; `drizzle-kit` runs one-off migrations, not a listening server.
- **Remediation options:** `overrides` → `esbuild@^0.28.2`; or upgrade `drizzle-kit` (currently `0.31.10`, latest `0.31.11`).
- **Regression risk:** Low-Medium (isolate `db:migrate` dry-run after override).

### 5. `react-router` (ReDoS + 3 Moderate) — **ALREADY PATCHED in lockfile**
- **Severity:** reported earlier; **resolved** in current `bun audit` (not in the 7 advisories).
- **Dependency path:** `@groww-trading/web → react-router-dom@7.18.8`
- **Affected range:** `>=6.0.0 <7.18.0`; installed `7.18.8` ≥ `7.18.0` → **patched (not vulnerable)**.

---

## Deployed Image Verification (not just lockfile)

| Package | Workspace lockfile | Deployed API image (`sha256:999b9382...`) | Verdict |
|---|---|---|---|
| `zod` (app runtime) | `4.6.7` | `zod@4.6.7` (`/app/node_modules/.bun/zod@4.6.7`) | **PATCHED** |
| `zod` (Swagger UI) | `3.25.76` (transitive) | `zod@3.25.76` (`/app/node_modules/.bun/zod@3.25.76`) | **Affected; runtime-reachable only via `/api-docs`** |
| `esbuild` | `0.18.20` (drizzle-kit) | Not in production API/engine image (migration/dev only) | Not applicable in runtime |

**Engine image (`sha256:52fec4c58a3cf511fc7b63cb03daba6c6980b86b3044115b0a700fd1889b5166`):** built via `apps/engine/Dockerfile` with `bun install --production` and **does NOT include Swagger/Scalar** (engine `Dockerfile` copies `apps/api/src/db`, `utils`, `apps/engine` only). Engine `zod@4.6.7` is the patched workspace copy.

---

## Recommendation

1. **Do NOT blank-accept.** Apply `overrides` (isolated branch) for `cross-spawn@^8.0.0`, `minimatch@^11.0.31`, `esbuild@^0.28.2` and evaluate `@scalar/types@^0.37.0` under the `swagger-zod.test.ts` guard.
2. **Restrict `/api-docs`** from public internet (Caddy dev-only auth/block) to close the only production-reachable affected path.
3. Run full CI (`validate:docs`, typecheck, lint, test, build, Playwright, Postgres, Dependency Audit, Secret Scan) + isolated image smoke after any override.

**Verdict:** `CONDITIONAL` — remediate advisories 1, 2, 3c, 4 via overrides + `/api-docs` restriction; audit only advisory 3's Swagger-UI instance remains **Accept-with-evidence** pending the `/api-docs` restriction. **Do not close Issue #51 without evidence.**
