# CCM — Claude Code Manager Docker image
# Sprint 37 — single-stage Bun image; CCM runs from source (no compile needed).
#
# Usage:
#   docker build -t ccm:latest .
#   docker run -p 3456:3456 \
#     -v ~/.claude:/home/ccm/.claude:ro \
#     -v ccm-data:/home/ccm/.ccm \
#     -e CCM_HOST=0.0.0.0 \
#     ccm:latest
#
# Or with docker-compose:
#   docker compose up

FROM oven/bun:1.3.0-alpine AS base

# Install minimum deps for sqlite native binding + healthcheck
RUN apk add --no-cache curl ca-certificates

WORKDIR /app

# Copy lockfile + package.json files first so docker layer cache survives
# unrelated source edits.
COPY package.json bun.lock ./
COPY packages/cli/package.json packages/cli/
COPY packages/server/package.json packages/server/
COPY packages/contracts/package.json packages/contracts/
COPY packages/shared/package.json packages/shared/
COPY packages/dashboard/package.json packages/dashboard/

# Install all workspace deps (ignore-scripts skips husky/lefthook setup
# which fails in container without git work tree).
RUN bun install --frozen-lockfile --ignore-scripts

# Now copy the rest of the source.
COPY tsconfig.base.json ./
COPY packages/ ./packages/

# Sprint 45: build dashboard static so server.ts can serve it on :3456 alongside
# the API. Single-port deployment — no separate Vite dev server in container.
# Output: packages/dashboard/dist/{index.html, assets/*}
RUN bun run --filter @ccm/dashboard build

# oven/bun image already has a non-root user `bun` (UID 1000). Reuse it for
# desktop volume-permission compatibility and create the home dirs CCM expects.
RUN mkdir -p /home/bun/.ccm/data /home/bun/.claude && \
    chown -R bun:bun /home/bun /app

USER bun
ENV HOME=/home/bun \
    CCM_HOST=0.0.0.0 \
    CCM_PORT=3456 \
    NODE_ENV=production

EXPOSE 3456

# Healthcheck — /health endpoint comes online after migrations + cold-start
# (which finishes fast on a fresh DB or empty Claude projects).
HEALTHCHECK --interval=15s --timeout=3s --start-period=120s --retries=3 \
  CMD curl -sf http://127.0.0.1:3456/health || exit 1

# Server entrypoint runs migrations on boot; data dir auto-created.
CMD ["bun", "packages/server/src/server.ts"]
