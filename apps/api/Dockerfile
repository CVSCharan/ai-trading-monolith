# syntax=docker/dockerfile:1
# Multi-stage build for the API (Elysia on Bun).
# builder: full deps + tsc compile of apps/api.
# runner: production deps only, compiled JS, non-root user.

FROM oven/bun:1.3-alpine AS builder
WORKDIR /app

# Every workspace manifest must be present so bun resolves the same workspace
# set the committed lockfile was generated from (otherwise --frozen-lockfile fails).
COPY package.json bun.lock ./
COPY packages/shared/package.json packages/shared/
COPY packages/strategy-core/package.json packages/strategy-core/
COPY apps/api/package.json apps/api/
COPY apps/engine/package.json apps/engine/
COPY apps/web/package.json apps/web/

RUN bun install --frozen-lockfile --ignore-scripts

COPY packages/shared packages/shared
COPY packages/strategy-core packages/strategy-core
COPY apps/api apps/api

RUN cd apps/api && bunx tsc

# ── Runtime ──────────────────────────────────────────────
FROM oven/bun:1.3-alpine AS runner
WORKDIR /app

COPY package.json bun.lock ./
COPY packages/shared/package.json packages/shared/
COPY packages/strategy-core/package.json packages/strategy-core/
COPY apps/api/package.json apps/api/
COPY apps/engine/package.json apps/engine/
COPY apps/web/package.json apps/web/

RUN bun install --frozen-lockfile --ignore-scripts --production

# Workspace packages are consumed as TypeScript sources (their exports point at
# src/index.ts), so the runner needs them alongside the compiled API output.
COPY packages/shared packages/shared
COPY packages/strategy-core packages/strategy-core
COPY --from=builder /app/apps/api/dist apps/api/dist
COPY apps/api/drizzle.config.ts apps/api/

RUN addgroup -S appgroup && adduser -S appuser -G appgroup && chown -R appuser:appgroup /app
USER appuser

ENV NODE_ENV=production
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1

CMD ["bun", "run", "apps/api/dist/index.js"]
