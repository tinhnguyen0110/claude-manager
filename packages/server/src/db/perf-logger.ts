/**
 * Sprint 87 T87-BE-3 — Optional slow-query logger for CCM DB operations.
 *
 * Opt-in via env: CCM_SLOW_QUERY_LOG=on (default OFF — tracing has cost).
 * Threshold: CCM_SLOW_QUERY_MS (default 100ms).
 *
 * Usage:
 *   import { wrapWithPerfLog } from './perf-logger.js'
 *   const result = wrapWithPerfLog('sessions_list', () => db.select()...all())
 *
 * Log format (JSON, goes to Pino logger):
 *   { level: 'warn', msg: 'slow_query', label: 'sessions_list', durationMs: 142 }
 *
 * Privacy: label is a hardcoded template string, NOT the raw SQL. No values logged.
 */

const SLOW_QUERY_LOG = process.env['CCM_SLOW_QUERY_LOG'] === 'on'
const THRESHOLD_MS = parseInt(process.env['CCM_SLOW_QUERY_MS'] ?? '100', 10) || 100

let _logger: { warn: (obj: object, msg: string) => void } | null = null

/**
 * Set the Pino logger instance for slow query reporting.
 * Call once at app startup. If not set, falls back to console.warn.
 */
export function initPerfLogger(logger: { warn: (obj: object, msg: string) => void }) {
  _logger = logger
}

/**
 * Wrap a synchronous DB operation with optional perf logging.
 * If CCM_SLOW_QUERY_LOG=on and elapsed ≥ threshold: logs a warning.
 *
 * @param label  Human-readable query identifier (template, no user values)
 * @param fn     Synchronous function that executes the query
 * @returns      Return value of fn
 */
export function wrapWithPerfLog<T>(label: string, fn: () => T): T {
  if (!SLOW_QUERY_LOG) return fn()

  const start = Date.now()
  try {
    return fn()
  } finally {
    const durationMs = Date.now() - start
    if (durationMs >= THRESHOLD_MS) {
      const logEntry = { label, durationMs, threshold: THRESHOLD_MS }
      if (_logger) {
        _logger.warn(logEntry, 'slow_query')
      } else {
        // Fallback before logger is initialized
        console.warn('[slow_query]', JSON.stringify(logEntry))
      }
    }
  }
}
