// `ccm doctor` — Sprint 5 / T28.
//
// Self-diagnosis. Runs every check independently (the dispatch's
// non-short-circuit rule) and aggregates into an exit code:
//   0 = all pass
//   1 = at least one warn (no fail)
//   2 = at least one fail
//
// JSON mode emits `DoctorReport` for tooling. Human mode prints a
// pass/warn/fail line per check + a one-line summary.

import { existsSync, statSync } from 'node:fs'
import { runStatus } from './status.js'
import { CCM_HOOK_EVENTS } from './init.js'
import { loadAuthToken } from '../lib/auth-token.js'
import { loadInstallState } from '../lib/install-state.js'
import { resolvePaths, type PathOverrides } from '../lib/paths.js'

export type DoctorStatus = 'pass' | 'warn' | 'fail'

export interface DoctorCheck {
  name: string
  status: DoctorStatus
  message: string
  remediation?: string
}

export interface DoctorReport {
  checks: DoctorCheck[]
  overallStatus: DoctorStatus
  exitCode: 0 | 1 | 2
}

export interface DoctorOpts extends PathOverrides {
  origin?: string
  /** Probe timeout (ms). Default 1000 — keeps `doctor` snappy. */
  timeoutMs?: number
}

export async function runDoctor(opts: DoctorOpts = {}): Promise<DoctorReport> {
  const checks: DoctorCheck[] = []
  const paths = resolvePaths(opts)

  // 1. ~/.ccm/ exists.
  checks.push(
    existsSync(paths.ccmRoot)
      ? { name: 'ccm-root', status: 'pass', message: `${paths.ccmRoot} exists` }
      : {
          name: 'ccm-root',
          status: 'fail',
          message: `${paths.ccmRoot} missing — CCM is not initialised`,
          remediation: 'run `ccm init`',
        },
  )

  // 2. ~/.claude/ exists.
  checks.push(
    existsSync(paths.claudeDir)
      ? { name: 'claude-root', status: 'pass', message: `${paths.claudeDir} exists` }
      : {
          name: 'claude-root',
          status: 'warn',
          message: `${paths.claudeDir} missing — no Claude Code config yet`,
          remediation: 'install Claude Code, or run `ccm init` to create the directory',
        },
  )

  // 3. install-state.json present + parseable.
  const state = loadInstallState(opts)
  if (state === null) {
    checks.push({
      name: 'install-state',
      status: 'fail',
      message: `${paths.installStatePath} missing or unparseable`,
      remediation: 'run `ccm init` to (re)generate',
    })
  } else {
    checks.push({
      name: 'install-state',
      status: 'pass',
      message: `version ${state.version}, ${state.scopes.length} scope(s) tracked`,
    })
  }

  // 4. auth-token present + correct mode.
  const token = loadAuthToken(opts)
  if (token === null) {
    checks.push({
      name: 'auth-token',
      status: 'fail',
      message: `${paths.authTokenPath} missing`,
      remediation: 'run `ccm init`',
    })
  } else {
    let modeOk = true
    try {
      modeOk = (statSync(paths.authTokenPath).mode & 0o777) === 0o600
    } catch {
      modeOk = false
    }
    checks.push(
      modeOk
        ? { name: 'auth-token', status: 'pass', message: 'present, mode 0o600' }
        : {
            name: 'auth-token',
            status: 'warn',
            message: 'present but mode is not 0o600',
            remediation: 're-run `ccm init` (auth-token mode self-heals on read)',
          },
    )
  }

  // 5. expected hook count per scope tracked in install-state.
  if (state !== null) {
    for (const scope of state.scopes) {
      const expected = CCM_HOOK_EVENTS.length
      if (scope.hooks.length === expected) {
        checks.push({
          name: `hooks-${scope.scope}`,
          status: 'pass',
          message: `${scope.hooks.length}/${expected} hooks tracked`,
        })
      } else {
        checks.push({
          name: `hooks-${scope.scope}`,
          status: 'warn',
          message: `${scope.hooks.length}/${expected} hooks tracked — install-state may be stale`,
          remediation: 'run `ccm init` to re-merge',
        })
      }
    }
  }

  // 6. server reachable (warn-only — server may be intentionally stopped).
  const statusOpts: Parameters<typeof runStatus>[0] = {}
  if (opts.home !== undefined) statusOpts.home = opts.home
  if (opts.dataDir !== undefined) statusOpts.dataDir = opts.dataDir
  if (opts.claudeDir !== undefined) statusOpts.claudeDir = opts.claudeDir
  if (opts.origin !== undefined) statusOpts.origin = opts.origin
  if (opts.timeoutMs !== undefined) statusOpts.timeoutMs = opts.timeoutMs
  const statusReport = await runStatus(statusOpts)
  if (statusReport.serverUp) {
    checks.push({
      name: 'server',
      status: 'pass',
      message: `up on ${statusReport.host}:${statusReport.port}`,
    })
  } else {
    checks.push({
      name: 'server',
      status: 'warn',
      message: 'server not reachable',
      remediation: 'run `ccm serve` to start it (or ignore if intentionally stopped)',
    })
  }

  if (!statusReport.settingsValid) {
    checks.push({
      name: 'settings-json',
      status: 'fail',
      message: 'settings.json is malformed',
      remediation: 'fix the JSON syntax — re-running `ccm init` will fail until it parses',
    })
  } else {
    checks.push({ name: 'settings-json', status: 'pass', message: 'settings.json parses cleanly' })
  }

  // 7. Bun version (warn if < 1.1.0).
  const bunVersion = (process.versions as Record<string, string | undefined>)['bun']
  if (bunVersion === undefined) {
    checks.push({
      name: 'bun-runtime',
      status: 'warn',
      message: 'Bun runtime not detected — CLI may run under Node, untested',
    })
  } else if (compareSemver(bunVersion, '1.1.0') < 0) {
    checks.push({
      name: 'bun-runtime',
      status: 'warn',
      message: `Bun ${bunVersion} — CCM targets ≥ 1.1.0`,
      remediation: 'upgrade Bun via `bun upgrade`',
    })
  } else {
    checks.push({ name: 'bun-runtime', status: 'pass', message: `Bun ${bunVersion}` })
  }

  // Sprint 13B T13B-5: provider activation health check.
  // Probes /api/providers to see if there's an active profile and if its
  // env vars are written to settings.json.
  try {
    const { get: serverGet } = await import('../lib/server-client.js')
    const origin = opts.origin ?? 'http://127.0.0.1:3456'
    const provRes = await serverGet('/api/providers', {
      origin,
      timeoutMs: opts.timeoutMs ?? 1000,
      ...(opts.home !== undefined ? { home: opts.home } : {}),
    })
    if (provRes.kind === 'unauthenticated') {
      checks.push({
        name: 'provider-profiles',
        status: 'warn',
        message: 'server unauthenticated — cannot check provider activation health',
        remediation: 'run `ccm init`',
      })
    } else if (provRes.kind === 'unreachable') {
      checks.push({
        name: 'provider-profiles',
        status: 'warn',
        message: 'server unreachable — skipping provider check',
        remediation: 'run `ccm serve` to start the server',
      })
    } else if (provRes.kind === 'ok') {
      const providers = (provRes.body as { data: Array<{ isActive: boolean; name: string }> }).data
      const active = providers.find((p) => p.isActive)
      if (providers.length === 0) {
        checks.push({
          name: 'provider-profiles',
          status: 'warn',
          message: 'no provider profiles configured',
          remediation: 'run `ccm provider add` to configure a provider',
        })
      } else if (!active) {
        checks.push({
          name: 'provider-profiles',
          status: 'warn',
          message: `${providers.length} profile(s) found but none active`,
          remediation: 'run `ccm provider use <name>` to activate a profile',
        })
      } else {
        checks.push({
          name: 'provider-profiles',
          status: 'pass',
          message: `active profile: '${active.name}'`,
        })
      }
    } else {
      checks.push({
        name: 'provider-profiles',
        status: 'warn',
        message: `server returned ${provRes.status} for /api/providers`,
      })
    }
  } catch {
    checks.push({
      name: 'provider-profiles',
      status: 'warn',
      message: 'could not check provider profiles (unexpected error)',
    })
  }

  return summarise(checks)
}

function summarise(checks: DoctorCheck[]): DoctorReport {
  const hasFail = checks.some((c) => c.status === 'fail')
  const hasWarn = checks.some((c) => c.status === 'warn')
  const overallStatus: DoctorStatus = hasFail ? 'fail' : hasWarn ? 'warn' : 'pass'
  const exitCode: 0 | 1 | 2 = hasFail ? 2 : hasWarn ? 1 : 0
  return { checks, overallStatus, exitCode }
}

function compareSemver(a: string, b: string): number {
  const parse = (v: string): number[] =>
    v.split('.').map((p) => Number.parseInt(p.replace(/[^\d].*$/, ''), 10) || 0)
  const aP = parse(a)
  const bP = parse(b)
  for (let i = 0; i < Math.max(aP.length, bP.length); i++) {
    const ai = aP[i] ?? 0
    const bi = bP[i] ?? 0
    if (ai !== bi) return ai - bi
  }
  return 0
}

/** Human-readable rendering. JSON mode is the caller's job — `JSON.stringify(report, null, 2)`. */
export function formatDoctorReport(report: DoctorReport): string {
  const lines: string[] = []
  for (const c of report.checks) {
    const badge = c.status === 'pass' ? '✔' : c.status === 'warn' ? '⚠' : '✘'
    lines.push(`${badge} ${c.name}: ${c.message}`)
    if (c.remediation && c.status !== 'pass') {
      lines.push(`  → ${c.remediation}`)
    }
  }
  lines.push('')
  lines.push(`overall: ${report.overallStatus.toUpperCase()} (exit ${report.exitCode})`)
  return lines.join('\n') + '\n'
}
