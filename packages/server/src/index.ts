// @ccm/server — public entry. Re-exports the production app + boot helpers.

export {
  createApp,
  type CreateAppOpts,
  type SseBroadcaster,
  NOOP_BROADCASTER,
  SERVER_VERSION,
} from './app.js'
export { boot, type BootOptions, type BootResult } from './server.js'
export { createLogger, type CcmLogger, type LoggerOptions, resolveLogPath } from './logging.js'
export { createDb, type CcmDb } from './db/index.js'

// Backwards-compat shim — Sprint 1 exposed `createServer` from this module.
// New code should import `createApp` instead. Kept here so nothing else has
// to change in tandem with the Sprint 4 rewrite.
import type { Hono } from 'hono'
import { createApp } from './app.js'
import { createLogger } from './logging.js'
import { createDb } from './db/index.js'

/**
 * @deprecated since Sprint 4. Use `createApp({ db, logger })` from
 * `@ccm/server/app`. Provided for the legacy `server.test.ts` harness; it
 * spins up an in-memory DB + silent logger so callers don't need to.
 */
export function createServer(): Hono {
  const { logger } = createLogger({ inMemory: true, level: 'silent' })
  const { db } = createDb(':memory:')
  return createApp({ db, logger })
}
