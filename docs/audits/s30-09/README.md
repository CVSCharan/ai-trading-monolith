# S30-09 — CI Runtime Qualification & Release Automation (Workflow Capability Audit)

> **Assessed:** 2027-01-02 (IST) against `origin/main` `cfe7594b68721c8a176645d749a642df4fce6c7f` (PR #59 merge)
> **Scope:** Evidence-backed capability audit of the existing CI/CD surface (`ci.yml`, `docker-publish.yml`, Dockerfiles, `scripts/smoke-test.ts`) to determine the smallest necessary extension that qualifies container images (API + engine) before any production deployment consideration.
> **Verdict:** Source-level pipeline qualifies source; **container runtime qualification is NOT covered today**. Proposed: one additive workflow reusing existing Dockerfiles + extended smoke test. Production deployment remains `HOLD`; live trading remains `NO-GO`.
> **Method:** All file:line references below were read directly from the repository at `cfe7594`.

---

## 1. Existing capability vs qualification gate matrix

| Qualification gate | Covered today? | Existing evidence (file:line) | Gap / reuse needed |
|---|---|---|---|
| Source check-in gates (typecheck, lint, unit, build) | ✅ | `.github/workflows/ci.yml:16-28` (install-and-typecheck), `:34-52` (test TZ matrix), `:205-215` (build) | None. Reuse as-is. |
| Frozen-lockfile install parity | ✅ | `ci.yml:21,39,65,102,161` `bun install --frozen-lockfile`; Dockerfiles both use `--frozen-lockfile` (`apps/api/Dockerfile:15,31`, `apps/engine/Dockerfile:13`) | None. |
| Postgres-backed integration (drizzle push + API/engine integration tests) | ✅ | `ci.yml:54-84` (postgres-integration), `:86-135` (playwright-e2e w/ `postgres:16-alpine` service) | Reuse `postgres:16-alpine` service pattern for container smoke. |
| Secret scanning (regex + gitleaks) | ✅ | `ci.yml:137-154`; `.gitleaks.toml` allowlist exists | None. Container smoke must not require new secrets. |
| Dependency audit baseline (fail on new advisory) | ✅ | `ci.yml:156-203` (baseline allowlist keyed by advisory id + pkg + owner + expiry) | None. Do not weaken. |
| **Container build (image artifact)** | ⚠️ Partial | `docker-publish.yml:16-50` (engine), `:51-81` (api) — builds + pushes `:latest` and `:${{ github.sha }}` to GHCR on `main` push to relevant paths + `workflow_dispatch` | **No scan, no digest capture, no smoke before push.** Publish runs on every relevant `main` commit even without qualification. |
| **Immutable image digest verification** | ❌ | No step reads `images` digest output anywhere (`docker-publish.yml` has no `load`/`metadata`/digest upload) | New: capture digests from a qualification build (`build-push-action` with `outputs: imageid/digest` or `docker build` + `docker inspect`). |
| **Container dependency inventory (runtime-reachable)** | ❌ | No runtime `node_modules` inspection inside built image. Audit doc `docs/audits/issue-51-assessment.md` verified deployed images manually via shell | New: inside built runner stage, record presence/version of `ws`, `js-yaml` (fixed in PR #59), `zod` runtime, absence of dev-only packages (esbuild under drizzle-kit; cross-spawn/minimatch under eslint). |
| **Container security scan (CVE)** | ❌ | No scanner (`trivy`/`grype`) anywhere in `.github/workflows/` | New: optional scan step on built images; must remain free (Trivy GHCR image scan is OSS, runs on runner). |
| **Container smoke tests (HTTP/health/auth/rbac)** | ⚠️ Partial | `scripts/smoke-test.ts` (S6-012) exercises API `/health`, demo auth, `/api/live/enable` 403, `maxSessions=3`; engine `/health` only. **Never runs inside a container in CI.** | New: run extended smoke-test **in the CI container** with `postgres:16-alpine` service; add WS handshake, `/api-docs` policy, engine `/ready` checks. |
| **Engine leadership isolation (single-leader, no prod DB)** | ❌ | `apps/engine/src/services/leader-lock.ts:31` `pg_advisory_lock(key 0x41495452)`; engine boots against `DATABASE_URL` (`apps/engine/src/config.ts:5-6`) | New: engine container smoke must point at the **isolated CI Postgres** (never prod), assert `/ready` `leader: true` on the CI DB, and never start a second engine against any shared DB. |
| **Runtime resource measurement** | ❌ | Deploy compose caps API `384m`/engine `320m` (`deploy/vps/docker-compose.yml:14,41`) | New: measure RSS/CPU inside isolated container, report against deploy caps. |
| **Rollback readiness check** | ❌ | Rollback candidates declared in `docs/releases.json` (`apiRollback` `35c31fc`, `api` `1324462`) but no CI check | Out of CI scope (VPS-side runbook); record digest pair as evidence, keep deployment manual. |

**Conclusion:** of the qualifying gates, only **source** gates are automated. **Container** gates (digest verification, runtime dep inventory, container scan, in-container smoke, leadership isolation, resource measurement) are missing entirely and are the smallest remaining gap between "CI merges" and "deployment-ready".

---

## 2. Reusable utilities (do not duplicate)

| Asset | Location | Reuse in qualification |
|---|---|---|
| API + engine + web Dockerfiles | `apps/api/Dockerfile`, `apps/engine/Dockerfile`, `apps/web/Dockerfile` | Build `api` and `engine` images for the workflow with `load: true` (no push). Web is Vercel-static; not containerized for prod. |
| Smoke-test framework | `scripts/smoke-test.ts` (S6-012) | Reuse as the core assertion runner; extend with WS + `/api-docs` + engine `/ready` + leadership assert. |
| Postgres service container pattern | `ci.yml:54-84`, `:86-90` | Reuse `postgres:16-alpine` with health-check for the isolated API/engine smoke DB. |
| Concurrency + repo `GITHUB_TOKEN` | `ci.yml:217-219`; `docker-publish.yml` `permissions: contents: read, packages: write` | New workflow: same concurrency guard `ci-${{ github.ref }}`, `contents: read` only (no push). |

---

## 3. Verified endpoint / auth / isolation facts (source-grounded)

- **API listen:** `apps/api/src/index.ts:173` `.listen(config.port)` (default `3000`).
- **API `/health`** (public, DB check → `503` on DB failure): `apps/api/src/index.ts:119-130`. Docker HEALTHCHECK: `apps/api/Dockerfile:52-53`.
- **API `/api-docs`** (Swagger, registered **before** `authPlugin`): `apps/api/src/index.ts:92` `.use(swagger({ path: '/api-docs' }))` → **reachable without auth**. This is the single prod-reachable affected path from Issue #51 (Swagger-UI `zod@3.25.76`). Smoke should assert `/api-docs` returns `200` **and** record that Caddy-internal blocking is the deployment-layer control (`deploy/vps/Caddyfile:8-9` blocks `/metrics`/`/ready`, not `/api-docs`; see Issue #51 recommendation `docs/audits/issue-51-assessment.md` — `/api-docs` restriction is a recommended remediation, currently not applied).
- **API public paths** (auth skip set): `/health`, `/ready`, `/metrics`, `/api/csp-report`, `/api/auth/*` auth routes, `/api/webhooks/*` — `apps/api/src/middleware/auth-middleware.ts:35-41`. **Note:** API has no `/ready` handler registered (only in skip list); engine does. Smoke must assert engine `/ready`, not API `/ready`.
- **API WS:** `/api/market/ws` requires session auth on `beforeHandle` (401) and on `open` close code `4001` — `apps/api/src/services/ws-manager.ts:141-169`. Private channels gated by `userId` (`:69-93`). Postgres `LISTEN 'trading_events'` bridge: `:110-139`.
- **Engine listen:** `apps/engine/src/index.ts:107-134` `.listen(config.port)` (default `3001`); `/health` `:108`; `/ready` `:109-125` calls `evaluateEngineReadiness` (`apps/engine/src/services/observability.ts:53-91` → `503` unless `leaderLeaseHeld && dbConnected && reconciliationHealthy ...`).
- **Engine leadership:** `LeaderLockService.acquire()` → `pg_try_advisory_lock(0x41495452)` (`apps/engine/src/services/leader-lock.ts:44-59`; key default `1095325010` = `0x41495452` in `apps/engine/src/config.ts:51`). **Single-leader invariant:** never point a qualification engine at the prod DB; use the isolated CI Postgres. Engine `DATABASE_URL` is required (config `z.string().url()` at `config.ts:5-6`).
- **Engine runtime deps that matter:** engine imports `WebSocket` from `ws` (`apps/engine/src/services/websocket-manager.ts:4-5`) — the exact package remediated by PR #59 (`ws@8.23.4` override). Also `js-yaml` was overridden. Both must be verified present/patched in the engine image.
- **Engine broker/data startup tolerance:** `growwClient.initialize()` failure is non-fatal when `ENABLE_LIVE_TRADING != 'true'` (`apps/engine/src/index.ts:155-162`); Upstox WS connect skips when no tokens set (`apps/engine/src/services/upstox-ws.ts:28-32`). So the engine **can boot isolated** with `ENABLE_LIVE_TRADING=false` and no broker creds, provided `DATABASE_URL`, `JWT_SECRET` are supplied.
- **Deploy env flags:** `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false` at `deploy/vps/docker-compose.yml:17-18,44-45`. Same flags for qualification to mirror prod.

---

## 4. Proposed minimal workflow design (S30-09.06)

**File:** `.github/workflows/container-qualify.yml` (new, additive). **Principle:** reuses existing Dockerfiles + `scripts/smoke-test.ts`; no new build pipeline; no digest/depulation of `docker-publish.yml`; no push; deployment stays manual.

**Trigger:** `workflow_dispatch` (manual, on demand) and `push` to `main` on `paths` identical to docker-publish (api/engine/shared/strategy-core code, `package.json`, `bun.lock`, Dockerfiles, this workflow). Approved-runner only via branch protection + manual dispatch for qualification of release candidates.

**Job `qualify`:** `runs-on: ubuntu-latest`, `permissions: contents: read` (no packages write).

Steps:
1. `actions/checkout@v4`.
2. `docker/setup-buildx-action@v3`.
3. `docker/build-push-action@v6` for `apps/api/Dockerfile` and `apps/engine/Dockerfile`: `context: .`, `platforms: linux/amd64`, `load: true`, `push: false`, tags `qualify:` + `${{ github.sha }}`; `outputs: digest` per image (captured as job outputs / step summary).
4. **Image digest verification:** create `apps/engine` + `apps/api` image sha (from buildx output); write to `GITHUB_STEP_SUMMARY` as immutable digest pair (mirror of `docs/releases.json` shape). **Fail if digest missing.**
5. **Runtime dependency inventory:** run a `docker run --entrypoint` inspection over each built image (since prod images drop dev tools; use `bun` present in `oven/bun`): assert `ws` and `js-yaml` resolve to the overridden patched versions (`ws@8.23.4`, `js-yaml@4.3.3`) in the runtime `node_modules`; record whether `esbuild`/`cross-spawn`/`minimatch` are present under prod deps (they should be absent, confirming dev-only exposure from the Issue #51 audit). Emit inventory JSON as an artifact.
6. **Container CVE scan (free):** `aquasecurity/trivy-action@master` on both built images (`severity: HIGH,CRITICAL`, `exit-code: 0` classified, report saved; do not hard-fail on pre-existing baseline without an owner-approved threshold — record scan JSON as evidence).
7. **Isolated runtime smoke:** `services: postgres:16-alpine` (same pattern as `ci.yml:86-90`); start API + engine **containers** on the runner network with `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false`, `DATABASE_URL` → CI Postgres, `JWT_SECRET`/`BETTER_AUTH_SECRET` ephemeral; run `scripts/smoke-test.ts` extended with:
   - WS: open authenticated `/api/market/ws` session, subscribe/unsubscribe a public channel (`ticks`), assert `{ ok:true }`; assert unauthenticated upgrade → `401`.
   - `/api-docs`: assert `200` (documenting public exposure).
   - Engine `/ready`: assert `200` with `checks.leaderLeaseHeld=true` and `leader:true` on the **isolated** CI Postgres; assert second engine container **fails to acquire** leader lock (`leader:false` / startup fatal) to prove single-leader isolation.
   - Resource: container `docker stats` / `docker inspect` memory measurements vs deploy caps (`api 384m`, `engine 320m`).
8. **Evidence artifact:** upload `qualify-<sha>-evidence/` (`*.json`, summaries, scan reports) with `actions/upload-artifact@v4` (retention-days default/bounded).
9. **No deployment step.** A human reviews evidence before any production action. Production deployment stays on the release runbook (`docs/deployment/vps-runbook.md`) with rollback candidates from `docs/releases.json`.

**Explicitly out of scope:** modifying `docker-publish.yml` to auto-deploy; adding paid scanning/billing; changing `docs/releases.json` deployed values; weakening the `dependency-audit` baseline; starting a second engine against any shared DB.

---

## 5. Files changed / added in this PR

**PR:** [#60](https://github.com/CVSCharan/ai-trading-monolith/pull/60) — `docs/s30-09-ci-qualification` → `main` (branch from `cfe7594`; `10/10` CI PASS, `MERGEABLE` `CLEAN`).

| File | Action |
|---|---|
| `docs/audits/s30-09/README.md` | **Added** (this audit). |
| `.github/workflows/container-qualify.yml` | **Added** (proposed minimal qualification workflow). |
| `scripts/smoke-test.ts` | Extended with WS, `/api-docs`, engine `/ready` + single-leader fail-fast, resource asserts (guarded so existing callers remain green). |
| `docs/planning/current-sprint.md`, `docs/PROJECT_STATUS.md`, `docs/planning/risk-register.md`, `docs/context/latest-handoff.md`, `docs/context/execution-log.md` | Status / evidence updates (no release-manifest value changes). |
