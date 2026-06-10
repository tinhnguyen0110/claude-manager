// `ccm status` — Sprint 5 / T27.
//
// Read-only health snapshot for the user / for `doctor` (T28). Probes the
// running CCM server via `GET /health`, inspects local install state, and
// returns a structured `StatusReport` plus a human-readable message + exit
// code (0 = healthy, 1 = something off).

import { readSettingsJson, SettingsParseError } from '@ccm/server/settings/reader'
import { loadAuthToken } from '../lib/auth-token.js'
import { loadInstallState } from '../lib/install-state.js'
import { isAlive, readPid } from '../lib/pid.js'
import { resolvePaths, type PathOverrides } from '../lib/paths.js'
import { getUnauthenticated as serverProbe } from '../lib/server-client.js'

export interface StatusOpts extends PathOverrides {
  /** Override origin (test isolation). Defaults to `http://127.0.0.1:3456`. */
  origin?: string
  /** Probe timeout. Default 1000ms. */
  timeoutMs?: number
}

export interface StatusReport {
  serverUp: boolean
  port: number
  host: string
  pid: number | null
  authTokenPresent: boolean
  settingsValid: boolean
  hooks: { scope: 'user' | 'project' | 'local'; count: number }[]
  /** Non-fatal warnings (e.g. settings parse errors, stale PID). */
  warnings: string[]
}

const DEFAULT_ORIGIN = 'http://127.0.0.1:3456'

/**
 * Build a structured report. Used by `ccm status` and (Sprint 5/T28)
 * `ccm doctor`. Never throws — every failure is captured in the report.
 */
export async function runStatus(opts: StatusOpts = {}): Promise<StatusReport> {
  const paths = resolvePaths(opts)
  const warnings: string[] = []

  const pid = readPid(opts)
  if (pid !== null && !isAlive(pid)) {
    warnings.push(`stale PID file (${paths.pidPath}) — process ${pid} is gone`)
  }

  const authTokenPresent = loadAuthToken(opts) !== null
  if (!authTokenPresent) {
    warnings.push('auth token missing — run `ccm init`')
  }

  // Settings check (we tolerate ENOENT; only flag malformed JSON).
  let settingsValid = true
  try {
    await readSettingsJson('user', { home: opts.home ?? paths.home })
  } catch (err) {
    if (err instanceof SettingsParseError) {
      settingsValid = false
      warnings.push(`settings.json malformed: ${err.message}`)
    } else {
      // Other IO errors — surface but don't claim invalid.
      warnings.push(`settings.json read error: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  // Hook counts come from install-state (canonical record of what `ccm init`
  // installed). The dispatch's expected shape is one entry per scope.
  const installState = loadInstallState(opts)
  const hooks = installState
    ? installState.scopes.map((s) => ({ scope: s.scope, count: s.hooks.length }))
    : []

  // Server probe via `/health` — unauthenticated per spec. Short timeout so
  // `ccm status` is snappy even when the server is down.
  const probe = await serverProbe('/health', {
    origin: opts.origin ?? DEFAULT_ORIGIN,
    timeoutMs: opts.timeoutMs ?? 1000,
    ...(opts.home !== undefined ? { home: opts.home } : {}),
    ...(opts.dataDir !== undefined ? { dataDir: opts.dataDir } : {}),
  })
  const serverUp = probe.kind === 'ok'
  if (!serverUp) {
    if (probe.kind === 'unauthenticated') {
      warnings.push('server reachable but rejected auth token')
    } else if (probe.kind === 'unreachable') {
      warnings.push(`server unreachable: ${probe.cause}`)
    } else {
      warnings.push(`server returned ${probe.status}`)
    }
  }

  // Port / host: we don't know without the server speaking up; default to
  // the conventional values. T28 doctor can reach into install-state config
  // when richer wiring lands.
  const port = 3456
  const host = '127.0.0.1'

  return {
    serverUp,
    port,
    host,
    pid,
    authTokenPresent,
    settingsValid,
    hooks,
    warnings,
  }
}

/** Human-readable single-line summary. */
export function formatStatusSummary(report: StatusReport): string {
  const lines: string[] = []
  lines.push(
    report.serverUp ? `✔ server up on ${report.host}:${report.port}` : '✘ server not running',
  )
  if (report.pid !== null) lines.push(`  pid:           ${report.pid}`)
  lines.push(`  auth token:    ${report.authTokenPresent ? 'present' : 'MISSING'}`)
  lines.push(`  settings:      ${report.settingsValid ? 'valid' : 'INVALID'}`)
  if (report.hooks.length === 0) {
    lines.push(`  hooks:         none installed`)
  } else {
    for (const h of report.hooks) lines.push(`  hooks (${h.scope}):    ${h.count}`)
  }
  for (const w of report.warnings) lines.push(`  ⚠ ${w}`)
  return lines.join('\n') + '\n'
}
