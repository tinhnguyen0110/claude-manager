/**
 * Standalone test server entrypoint — Sprint 4 / T24+T25.
 *
 * Run with:  bun test/helpers/test-server-main.ts
 *
 * Starts the real Hono app on a random free port with an isolated :memory:
 * SQLite DB. Writes `READY:<port>\n` to stdout when the server is up so the
 * parent process (realserver-global-setup.ts) can capture the port and build
 * the base URL.
 *
 * Accepts env vars:
 *   TEST_DATA_DIR   — directory for settings.json (created if missing)
 *   TEST_SERVER_PORT — force a specific port instead of 0 (default: random)
 *
 * Shuts down cleanly on SIGTERM / SIGINT.
 */

import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import { createApp } from '../../src/app.js'
import { createDb } from '../../src/db/index.js'
import { createLogger } from '../../src/logging.js'
import { Broadcaster } from '../../src/sse/broadcaster.js' // T23 ✅

async function main(): Promise<void> {
  // Isolated data directory (never touch real ~/.claude during tests)
  const dataDir =
    process.env['TEST_DATA_DIR'] ??
    join(tmpdir(), `ccm-ts-${Date.now()}-${Math.random().toString(36).slice(2)}`)

  await mkdir(join(dataDir, '.claude'), { recursive: true })

  // In-memory SQLite with migrations auto-applied
  const dbHandle = createDb(':memory:')

  // Silent logger — test output must not be polluted by pino logs
  const { logger, dispose: disposeLogger } = createLogger({ inMemory: true })

  // Broadcaster — T23 ✅
  const broadcaster = new Broadcaster()

  // Build Hono app (T20 ✅)
  // Pass settingsCwd + settingsHome so settings.json reads/writes are isolated
  // to the test dataDir rather than touching the real ~/.claude/settings.json.
  const app = createApp({
    db: dbHandle.db,
    logger,
    broadcaster,
    bootTimeMs: Date.now(),
    settingsCwd: dataDir,
    settingsHome: dataDir,
  })

  // Bind on random free port (or forced port for debugging)
  const port = Number(process.env['TEST_SERVER_PORT'] ?? 0)
  const server = Bun.serve({
    port,
    hostname: '127.0.0.1',
    fetch: app.fetch,
  })

  const actualPort = (server as unknown as { port: number }).port

  // Signal readiness to the parent process
  process.stdout.write(`READY:${actualPort}\n`)

  // Graceful shutdown
  function shutdown(): void {
    try {
      server.stop()
    } catch {
      /* ignore */
    }
    dbHandle.close()
    disposeLogger()
    process.exit(0)
  }

  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

main().catch((err) => {
  process.stderr.write(`[test-server-main] Fatal: ${String(err)}\n`)
  process.exit(1)
})
