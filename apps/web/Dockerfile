# syntax=docker/dockerfile:1
# Dev-only image for the web app (Vite dev server). Production web is a static
# Vercel deploy (see docs/deployment/vercel-deployment.md), not a container.
FROM oven/bun:1.3-alpine
WORKDIR /app

COPY package.json bun.lock ./
COPY packages/shared/package.json packages/shared/
COPY packages/strategy-core/package.json packages/strategy-core/
COPY apps/api/package.json apps/api/
COPY apps/engine/package.json apps/engine/
COPY apps/web/package.json apps/web/

RUN bun install --frozen-lockfile --ignore-scripts

COPY packages/shared packages/shared
COPY packages/strategy-core packages/strategy-core
COPY apps/web apps/web

EXPOSE 5173
WORKDIR /app/apps/web
CMD ["bun", "run", "dev", "--host", "0.0.0.0"]
