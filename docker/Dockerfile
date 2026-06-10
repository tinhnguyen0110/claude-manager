# CCM Server — Dockerfile
# Target: functional image with bun runtime + source + deps
#
# Strategy: .dockerignore excludes local node_modules from COPY context.
# bun install --ignore-scripts installs at root only, so packages/server has
# no local node_modules to confuse bun's resolution (it walks up to root).
# --ignore-scripts skips lefthook (requires git, not available in alpine).
#
# Usage:
#   docker build -f docker/Dockerfile -t ccm-server:latest .
#   docker run -p 3456:3456 -v $HOME/.ccm:/root/.ccm ccm-server:latest

FROM oven/bun:1.3-alpine

# CCM data directory (mount as volume for persistence)
ENV CCM_DATA_DIR=/data

# Server defaults
ENV CCM_PORT=3456
ENV CCM_HOST=0.0.0.0
ENV NODE_ENV=production

WORKDIR /app

# Copy ALL workspace package.json manifests first (layer caching).
# bun install requires every listed workspace package.json to be present.
COPY package.json bun.lock ./
COPY packages/server/package.json packages/server/
COPY packages/contracts/package.json packages/contracts/
COPY packages/shared/package.json packages/shared/
COPY packages/cli/package.json packages/cli/
COPY packages/dashboard/package.json packages/dashboard/

# Install only PRODUCTION dependencies (no vitest, drizzle-kit, etc.) to keep image small
# --production: only installs "dependencies", skips "devDependencies"
# --ignore-scripts: skips lefthook (needs git, not in alpine)
# .dockerignore ensures no local node_modules are copied in later COPY steps.
RUN bun install --frozen-lockfile --production --ignore-scripts

# Copy source packages (node_modules excluded by .dockerignore at repo root)
COPY packages/server packages/server
COPY packages/contracts packages/contracts
COPY packages/shared packages/shared

# Health check — alpine has wget
HEALTHCHECK --interval=10s --timeout=3s --retries=3 --start-period=5s \
  CMD wget -qO- http://localhost:3456/health > /dev/null || exit 1

# Non-root user
RUN addgroup -S ccm && adduser -S ccm -G ccm && \
    chown -R ccm:ccm /app
USER ccm

EXPOSE 3456

# Data directory will be created by server on first boot
VOLUME ["/data"]

# Run from server package directory so bun resolves node_modules by walking up:
# /app/packages/server → /app/packages → /app/node_modules (root, has all deps)
# src/server.ts is the actual entrypoint (has Bun.serve + boot).
# src/index.ts is a re-export library module — it exits immediately.
WORKDIR /app/packages/server
ENTRYPOINT ["bun", "run", "src/server.ts"]
