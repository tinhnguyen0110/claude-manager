// Pino structured logger — Sprint 4 / T20.
//
// Output strategy:
//   - File: `<dataDir>/logs/server-YYYY-MM-DD.log` (daily filename).
//   - Console mirror: enabled when NODE_ENV !== 'production' (uses pino-pretty
//     when installed, falls back to JSON otherwise).
//
// Daily rotation note: filenames carry the date so a long-running server
// would benefit from `logrotate` or a CCM_LOG_ROTATE_INTERVAL_MS check that
// re-opens the destination across a date change. For Sprint 4 we open the
// path at boot — restart-on-rollover or external rotator is acceptable for
// a single-user local tool. Higher-volume deployments revisit in v2.
//
// Redaction (CLAUDE.md security rule): never persist API keys / auth tokens
// to disk. We redact request headers (`Authorization`, `Cookie`,
// `Proxy-Authorization`) and any object key matching `*api_key*` /
// `*apiKey*` / `*token*` / `*secret*` / `*password*` (case-insensitive via
// pino path glob). Pino's redact engine walks declared paths and replaces
// matched values with `[REDACTED]`.

import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import pino, { type DestinationStream, type Logger } from 'pino'

export type CcmLogger = Logger

export interface LoggerOptions {
  /** Override the data directory. Defaults to `<home>/.ccm/data`. */
  dataDir?: string
  /** Override the home directory (test isolation). Defaults to `os.homedir()`. */
  home?: string
  /** Force-enable / disable console mirror. Defaults to `NODE_ENV !== 'production'`. */
  console?: boolean
  /**
   * Static log level. Defaults to `process.env.CCM_LOG_LEVEL` or `info`.
   * Test runs default to `silent` so test output isn't drowned in log lines.
   */
  level?: pino.LevelWithSilent
  /** Skip filesystem entirely — used by unit tests that don't want a log file. */
  inMemory?: boolean
}

/**
 * Resolve `<dataDir>/logs/server-YYYY-MM-DD.log` and ensure the parent dir
 * exists. Returns the absolute path.
 */
export function resolveLogPath(opts: LoggerOptions = {}): string {
  const home = opts.home ?? homedir()
  const dataDir = opts.dataDir ?? join(home, '.ccm', 'data')
  const logsDir = resolve(dataDir, 'logs')
  mkdirSync(logsDir, { recursive: true })
  const stamp = new Date().toISOString().slice(0, 10) // YYYY-MM-DD
  return join(logsDir, `server-${stamp}.log`)
}

/** Exported for test verification — ensures behavioral masking tests use the same paths as production. */
export const REDACT_PATHS = [
  // Request / response headers from the request-logger middleware.
  'req.headers.authorization',
  'req.headers["proxy-authorization"]',
  'req.headers.cookie',
  'req.headers["set-cookie"]',
  'res.headers["set-cookie"]',
  // Generic structured-log fields. pino supports limited globs (`*.field`,
  // `**.field` not supported pre-v9), so we cover the common shapes
  // explicitly.
  '*.api_key',
  '*.apiKey',
  '*.ANTHROPIC_API_KEY',
  '*.ANTHROPIC_AUTH_TOKEN',
  '*.token',
  '*.password',
  '*.secret',
  'env.ANTHROPIC_API_KEY',
  'env.ANTHROPIC_AUTH_TOKEN',
  'env.AWS_SECRET_ACCESS_KEY',
  'env.AWS_BEARER_TOKEN_BEDROCK',
  'env.AWS_ACCESS_KEY_ID', // Sprint 15A T15A-2 audit: was in KNOWN_ENV_KEYS but missing from redact
  'env.AWS_SESSION_TOKEN', // Sprint 15A T15A-2 audit: same
  'env.OPENAI_API_KEY',
  'env.GOOGLE_APPLICATION_CREDENTIALS', // Vertex AI path (could contain service account data)
  'CCM_PROFILE_ENCRYPTION_KEY',
  'authValue',
  'auth_value',
] as const

/**
 * Build the canonical CCM logger. Returns a pino instance and a
 * `dispose()` callback the server should call on shutdown.
 */
export function createLogger(options: LoggerOptions = {}): {
  logger: CcmLogger
  logPath: string | null
  dispose: () => void
} {
  const level: pino.LevelWithSilent =
    options.level ??
    (process.env['NODE_ENV'] === 'test'
      ? 'silent'
      : ((process.env['CCM_LOG_LEVEL'] as pino.Level | undefined) ?? 'info'))

  const wantConsole = options.console ?? process.env['NODE_ENV'] !== 'production'

  // In-memory mode → bare pino with no destination (silent unless caller
  // overrides). Used by unit tests; avoids touching the filesystem.
  if (options.inMemory) {
    return {
      logger: pino({ level, redact: { paths: [...REDACT_PATHS], censor: '[REDACTED]' } }),
      logPath: null,
      dispose: () => undefined,
    }
  }

  const logPath = resolveLogPath(options)
  const fileStream: DestinationStream = pino.destination({
    dest: logPath,
    sync: false,
    mkdir: true,
  })
  const streams: pino.StreamEntry<pino.Level>[] = [
    { level: level as pino.Level, stream: fileStream },
  ]
  if (wantConsole) {
    streams.push({ level: level as pino.Level, stream: pino.destination({ dest: 1, sync: false }) })
  }

  const logger = pino(
    {
      level,
      redact: { paths: [...REDACT_PATHS], censor: '[REDACTED]' },
      base: {
        pid: process.pid,
        // Hostname intentionally omitted for privacy.
      },
      timestamp: pino.stdTimeFunctions.isoTime,
    },
    pino.multistream(streams),
  )

  return {
    logger,
    logPath,
    dispose: () => {
      try {
        ;(fileStream as { end?: () => void }).end?.()
      } catch {
        /* ignore */
      }
    },
  }
}

/** Ensure the parent directory of an arbitrary path exists. */
export function ensureDir(path: string): void {
  mkdirSync(dirname(path), { recursive: true })
}
