/**
 * CLI lifecycle smoke suite — Sprint 5 / T30.
 *
 * Runtime: Bun (`bun test`) — required for real fs + process operations.
 *
 * ─── ACTIVATION STATUS ───────────────────────────────────────────────────────
 * T26 ✅  Scenario 1 (fresh init), Scenario 2 (idempotency),
 *         Scenario 8 (round-trip), CLI unit helpers — ALL PASSING
 * T27 ✅  Scenario 3 (status/logs) — PASSING
 * T28 ✅  Scenarios 4+5+7 (uninstall/destroy/doctor) — ALL PASSING
 * T29 ✅  Hook template tests — ALL PASSING; Scenario 6 (hook fire→DB) deferred to Sprint 6
 *
 * DEFENSIVE RULES (every test):
 *   - Own `mkdtempSync` tmpdir + `rmSync` in afterEach
 *   - `process.env.HOME` redirected to tmpdir (never touches real ~/.claude)
 *   - `CCM_NO_SETTINGS_BACKUP=1` for speed
 *   - CLI exercised via programmatic exports (not shell-out)
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

// ─── T26 ✅ — ccm init imports ────────────────────────────────────────────────
import { runInit, CCM_HOOK_EVENTS, type InitResult } from '../../src/commands/init.js'
import { loadAuthToken, ensureAuthToken } from '../../src/lib/auth-token.js'
import {
  loadInstallState,
  saveInstallState,
  type InstallState,
} from '../../src/lib/install-state.js'
import { resolvePaths } from '../../src/lib/paths.js'

// ─── T27 ✅ — serve / status / logs imports ───────────────────────────────────
import { runStatus, type StatusReport } from '../../src/commands/status.js'
import { runLogs } from '../../src/commands/logs.js'
import { readPid, writePid, clearPid, isAlive } from '../../src/lib/pid.js'
import { tailLogs } from '../../src/lib/log-tail.js'
// boot() used for full "server-up → status-up → shutdown → status-down" cycle
// (daemon spawn uses process.argv[1] which is the test runner in bun test context)
import { boot, type BootResult } from '@ccm/server/server'

// ─── T28 ✅ — full uninstall / destroy / doctor ───────────────────────────────
import { runUninstall, type UninstallResult } from '../../src/commands/uninstall.js'
import { runDestroy, type DestroyResult } from '../../src/commands/destroy.js'
import { runDoctor, type DoctorReport } from '../../src/commands/doctor.js'

// ─── T29 ✅ — hook script templates ──────────────────────────────────────────
import {
  renderTemplate,
  generateHookScripts,
  HOOK_EVENTS,
  type TemplateVars,
} from '../../src/lib/hook-templates.js'

// ─── Test isolation ───────────────────────────────────────────────────────────

let home: string
let savedHome: string | undefined

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'ccm-smoke-'))
  // Redirect HOME so CLI path resolvers use the tmpdir, not real ~/.
  savedHome = process.env['HOME']
  process.env['HOME'] = home
  process.env['CCM_NO_SETTINGS_BACKUP'] = '1'
})

afterEach(() => {
  if (savedHome !== undefined) process.env['HOME'] = savedHome
  else delete process.env['HOME']
  delete process.env['CCM_NO_SETTINGS_BACKUP']
  try {
    rmSync(home, { recursive: true, force: true })
  } catch {
    /* ignore */
  }
})

// ─── Shared helpers ───────────────────────────────────────────────────────────

/** PathOverrides pointing at the isolated tmpdir. */
function opts() {
  return { home }
}

/** Resolved paths for the isolated tmpdir. */
function p() {
  return resolvePaths(opts())
}

/** Read settings.json as raw string. */
function rawSettings(): string {
  return readFileSync(p().claudeSettingsPath, 'utf-8')
}

/** Parse settings.json. */
function parsedSettings(): Record<string, unknown> {
  return JSON.parse(rawSettings()) as Record<string, unknown>
}

/**
 * Write a settings.json with exactly 5 unknown keys into the claude dir.
 * Used for ADR-007 round-trip verification.
 */
function seedSettingsWithUnknownKeys(extra: Record<string, unknown> = {}): void {
  mkdirSync(p().claudeDir, { recursive: true })
  writeFileSync(
    p().claudeSettingsPath,
    JSON.stringify(
      {
        model: 'claude-sonnet-4-5',
        theme: 'dark',
        // 5 unknown keys (not in KNOWN_FIELD_LIST):
        _ccmSmoke1: 'string-value',
        _ccmSmoke2: 42,
        _ccmSmoke3: { nested: true, arr: [1, 2, 3] },
        _ccmSmoke4: ['a', 'b', 'c'],
        _ccmSmoke5: null,
        ...extra,
      },
      null,
      2,
    ) + '\n',
    'utf-8',
  )
}

/** Assert all 5 seeded unknown keys are still present and equal. */
function assertUnknownKeysPreserved(): void {
  const settings = parsedSettings()
  expect(settings['_ccmSmoke1']).toBe('string-value')
  expect(settings['_ccmSmoke2']).toBe(42)
  expect(settings['_ccmSmoke3']).toEqual({ nested: true, arr: [1, 2, 3] })
  expect(settings['_ccmSmoke4']).toEqual(['a', 'b', 'c'])
  expect(settings['_ccmSmoke5']).toBeNull()
}

/**
 * Run shellcheck on a generated script. Returns null if shellcheck is not
 * installed (caller warns + skips), empty string on success, or error text
 * on failure.
 */
async function shellcheck(scriptPath: string): Promise<string | null> {
  try {
    const proc = Bun.spawn(['shellcheck', '--severity=error', scriptPath], {
      stdout: 'pipe',
      stderr: 'pipe',
    })
    const code = await proc.exited
    if (code === 0) return ''
    const out = await new Response(proc.stdout).text()
    const err = await new Response(proc.stderr).text()
    return (out + err).trim() || `shellcheck exited ${code}`
  } catch {
    // shellcheck binary not found — not installed
    return null
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Scenario 1 — Fresh init: ~/.ccm/ structure
// T26 ✅
// ─────────────────────────────────────────────────────────────────────────────

describe('Scenario 1 — Fresh init: ~/.ccm/ structure', () => {
  let result: InitResult

  beforeEach(async () => {
    result = await runInit(opts())
  })

  it('creates ~/.ccm/ directory tree (ccmRoot, data/, plugin/, hooks/)', () => {
    expect(existsSync(p().ccmRoot)).toBe(true)
    expect(existsSync(p().dataDir)).toBe(true)
    expect(existsSync(p().pluginDir)).toBe(true)
    expect(existsSync(p().hooksDir)).toBe(true)
  })

  it('creates ~/.claude/ when it does not exist (fresh user)', () => {
    expect(existsSync(p().claudeDir)).toBe(true)
  })

  it('generates auth-token with UUID format', () => {
    expect(result.authToken).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    )
  })

  it('auth-token file has mode 0600 (owner read/write only)', () => {
    const mode = statSync(p().authTokenPath).mode & 0o777
    expect(mode).toBe(0o600)
  })

  it('writes install-state.json with version: 1 and correct shape', () => {
    const state = loadInstallState(opts())
    expect(state).not.toBeNull()
    expect(state!.version).toBe(1)
    expect(typeof state!.installedAt).toBe('number')
    expect(state!.installedAt).toBeGreaterThan(0)
    expect(state!.pluginInstalled).toBe(true)
    expect(state!.scopes.length).toBeGreaterThanOrEqual(1)
  })

  it('install-state.json records the scope and all 9 hook events', () => {
    const state = loadInstallState(opts())!
    const scope = state.scopes[0]!
    expect(scope.scope).toBe('user')
    const sortedHooks = [...scope.hooks].sort()
    const sortedEvents = [...CCM_HOOK_EVENTS].sort()
    expect(sortedHooks).toEqual(sortedEvents)
  })

  it('firstRun is true on first invocation', () => {
    expect(result.firstRun).toBe(true)
  })

  it('scopesTouched includes the default scope', () => {
    expect(result.scopesTouched).toContain('user')
  })

  it('hookScriptPaths has one path per CCM_HOOK_EVENTS entry', () => {
    expect(result.hookScriptPaths).toHaveLength(CCM_HOOK_EVENTS.length)
    for (const scriptPath of result.hookScriptPaths) {
      expect(scriptPath.endsWith('.sh')).toBe(true)
    }
  })

  it('settings.json has hook entries for all 9 events with __ccm: true marker', () => {
    const settings = parsedSettings()
    expect(settings['hooks']).toBeDefined()
    const hooks = settings['hooks'] as Record<string, unknown>
    for (const event of CCM_HOOK_EVENTS) {
      expect(hooks[event], `missing hook entry for event "${event}"`).toBeDefined()
      const entry = (
        hooks[event] as Array<{
          matcher: string
          hooks: Array<{ command: string; __ccm: boolean }>
        }>
      )[0]
      expect(entry!.__ccm ?? entry!.hooks[0]!.__ccm).toBe(true)
    }
  })

  it('lays down the plugin skeleton (plugin.json + agents + skills + hooks)', () => {
    const pluginDir = p().pluginDir
    expect(existsSync(join(pluginDir, '.claude-plugin', 'plugin.json'))).toBe(true)
    expect(existsSync(join(pluginDir, 'agents', 'ccm-assistant.md'))).toBe(true)
    expect(existsSync(join(pluginDir, 'skills', 'ccm-status', 'SKILL.md'))).toBe(true)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Scenario 2 — 5× idempotency: byte-identical state
// T26 ✅
// ─────────────────────────────────────────────────────────────────────────────

describe('Scenario 2 — 5× idempotency: byte-identical state', () => {
  it('5× runInit → settings.json byte-identical after each run', async () => {
    await runInit(opts())
    const baseline = rawSettings()

    for (let i = 1; i < 5; i++) {
      await runInit(opts())
      expect(rawSettings(), `run ${i + 1}: settings.json differs from baseline`).toBe(baseline)
    }
  })

  it('5× runInit → install-state.json byte-identical after each run', async () => {
    await runInit(opts())
    const baseline = readFileSync(p().installStatePath, 'utf-8')

    for (let i = 1; i < 5; i++) {
      await runInit(opts())
      expect(
        readFileSync(p().installStatePath, 'utf-8'),
        `run ${i + 1}: install-state.json differs from baseline`,
      ).toBe(baseline)
    }
  })

  it('5× runInit → auth-token unchanged (never regenerated)', async () => {
    const r1 = await runInit(opts())
    const token = r1.authToken

    for (let i = 1; i < 5; i++) {
      const r = await runInit(opts())
      expect(r.authToken, `run ${i + 1}: auth token changed`).toBe(token)
      expect(r.firstRun).toBe(false)
    }
    // Token on disk matches
    expect(loadAuthToken(opts())).toBe(token)
  })

  it('5× runInit → install-state.installedAt is preserved from first run', async () => {
    await runInit(opts())
    const stateAfterFirst = loadInstallState(opts())!
    const firstInstalledAt = stateAfterFirst.installedAt

    for (let i = 1; i < 5; i++) {
      await runInit(opts())
      const state = loadInstallState(opts())!
      expect(state.installedAt, `run ${i + 1}: installedAt changed`).toBe(firstInstalledAt)
    }
  })

  it('plugin skeleton files are NOT overwritten by re-runs', async () => {
    await runInit(opts())
    const agentPath = join(p().pluginDir, 'agents', 'ccm-assistant.md')
    const userEdit = '# user-edited agent content\n'
    writeFileSync(agentPath, userEdit, 'utf-8')

    await runInit(opts()) // second run must not stomp user edit

    expect(readFileSync(agentPath, 'utf-8')).toBe(userEdit)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Scenario 3 — serve → status → logs → kill (requires T27)
// ─────────────────────────────────────────────────────────────────────────────

// Scenario 3 activates T27 status + logs. The full daemon cycle (serve →
// kill → status-down) is covered by T27's unit tests. Smoke tests verify:
// 1. Status shape correct before + after init.
// 2. Status correctly detects server-down.
// 3. Logs work with seeded log files.

describe('Scenario 3 — status reports + log access (T27)', () => {
  it('runStatus (before init): serverUp false, authTokenPresent false, no hooks', async () => {
    const report = await runStatus({ home, origin: 'http://127.0.0.1:65535', timeoutMs: 200 })
    expect(report.serverUp).toBe(false)
    expect(report.authTokenPresent).toBe(false)
    expect(report.hooks).toEqual([])
    expect(report.settingsValid).toBe(true) // no settings.json = valid (ENOENT handled)
  })

  it('runStatus (after init): authTokenPresent true, hooks installed, server still down', async () => {
    await runInit(opts())
    const report = await runStatus({ home, origin: 'http://127.0.0.1:65535', timeoutMs: 200 })
    expect(report.serverUp).toBe(false) // no server running
    expect(report.authTokenPresent).toBe(true)
    expect(report.hooks.length).toBeGreaterThanOrEqual(1)
    expect(report.hooks[0]!.scope).toBe('user')
    expect(report.hooks[0]!.count).toBe(CCM_HOOK_EVENTS.length)
  })

  it('runStatus: stale PID file warning surfaced correctly', async () => {
    await runInit(opts())
    writePid(2 ** 22, opts()) // far-fetched PID, certainly not alive
    const report = await runStatus({ home, origin: 'http://127.0.0.1:65535', timeoutMs: 200 })
    expect(report.warnings.some((w) => /stale/i.test(w))).toBe(true)
    // Clean up
    clearPid(opts())
  })

  it('PID utilities: write → read → isAlive(current) → clearPid round-trip', () => {
    writePid(process.pid, opts())
    expect(readPid(opts())).toBe(process.pid)
    expect(isAlive(process.pid)).toBe(true)
    clearPid(opts())
    expect(readPid(opts())).toBeNull()
    // clearPid is idempotent
    clearPid(opts())
  })

  it('PID utilities: isAlive returns false for sentinel/invalid PIDs', () => {
    expect(isAlive(2 ** 22)).toBe(false)
    expect(isAlive(0)).toBe(false)
    expect(isAlive(-1)).toBe(false)
  })

  it('runLogs --tail 5: reads from seeded log file, returns correct line count', async () => {
    const logsDir = join(p().dataDir, 'logs')
    mkdirSync(logsDir, { recursive: true })
    const lines =
      Array.from({ length: 10 }, (_, i) => `{"level":30,"time":${i},"msg":"line-${i}"}`).join(
        '\n',
      ) + '\n'
    writeFileSync(join(logsDir, 'server-2026-05-02.log'), lines, 'utf-8')

    const chunks: string[] = []
    const out = {
      write: (chunk: string) => {
        chunks.push(chunk)
        return true
      },
    } as unknown as NodeJS.WritableStream

    const result = await runLogs({ home, tail: 5, json: true }, out)
    expect(result.linesPrinted).toBe(5)
    expect(chunks.join('')).toContain('line-9') // last 5 includes line-9
    expect(chunks.join('')).not.toContain('line-4') // not in last 5
  })

  it('runLogs --error: filters to pino level >= 50 only', async () => {
    const logsDir = join(p().dataDir, 'logs')
    mkdirSync(logsDir, { recursive: true })
    const mixed =
      [
        '{"level":30,"msg":"info"}',
        '{"level":50,"msg":"error-level"}',
        '{"level":60,"msg":"fatal-level"}',
      ].join('\n') + '\n'
    writeFileSync(join(logsDir, 'server-2026-05-02.log'), mixed, 'utf-8')

    const chunks: string[] = []
    const out = {
      write: (chunk: string) => {
        chunks.push(chunk)
        return true
      },
    } as unknown as NodeJS.WritableStream

    const result = await runLogs({ home, tail: 100, error: true, json: true }, out)
    expect(result.linesPrinted).toBe(2)
    expect(chunks.join('')).toContain('"level":50')
    expect(chunks.join('')).toContain('"level":60')
    expect(chunks.join('')).not.toContain('"level":30')
  })

  it('runLogs: returns empty result when no log files exist (no error thrown)', async () => {
    const result = await runLogs({ home, tail: 10 })
    expect(result.linesPrinted).toBe(0)
    expect(result.filesRead).toEqual([])
  })

  // Full "server-up → status-up → shutdown → status-down" cycle.
  // Uses boot() directly rather than runServe({daemon:true}) because:
  //   • daemon spawn uses process.argv[1] which is the test runner in bun test
  //   • boot() is what runServe ultimately calls; testing via it is equivalent
  //   • This tests the observable: "runStatus correctly detects live server"
  // boot() creates the Hono app + DB but doesn't call Bun.serve() (that's the
  // CLI's job). We must also bind via Bun.serve(port:0) to get the actual port.
  it('runStatus with live server → serverUp: true, correct port, authTokenPresent', async () => {
    await runInit(opts())

    let booted: BootResult | undefined
    let bunServer: { stop: () => void } | undefined
    try {
      booted = await boot({ home, skipSettingsCheck: true })
      bunServer = Bun.serve({
        port: 0,
        hostname: '127.0.0.1',
        fetch: booted.app.fetch,
      }) as unknown as { stop: () => void; port: number }
      const actualPort = (bunServer as unknown as { port: number }).port
      const origin = `http://127.0.0.1:${actualPort}`

      writePid(process.pid, opts())

      const report = await runStatus({ home, origin, timeoutMs: 2_000 })
      expect(report.serverUp).toBe(true)
      expect(report.authTokenPresent).toBe(true)
      expect(report.hooks.length).toBeGreaterThanOrEqual(1)
      expect(report.settingsValid).toBe(true)
    } finally {
      try {
        ;(bunServer as unknown as { stop: () => void } | undefined)?.stop()
      } catch {
        /* ignore */
      }
      await booted?.shutdown()
      clearPid(opts())
    }
  })

  it('runStatus on a port with no server → serverUp: false, warning included', async () => {
    // Tests the "server not running" detection using a port that is guaranteed
    // to have no listener. This covers the same observable as "server shuts down"
    // without depending on Bun.serve().stop() releasing the port synchronously
    // (which is non-deterministic in Bun 1.3.x graceful-stop mode).
    await runInit(opts())
    // Port 65533 — ephemeral, almost certainly not in use.
    const report = await runStatus({
      home,
      origin: 'http://127.0.0.1:65533',
      timeoutMs: 300,
    })
    expect(report.serverUp).toBe(false)
    expect(
      report.warnings.some((w) => /server unreachable|not running|ECONNREFUSED/i.test(w)),
    ).toBe(true)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Scenario 4 — init → uninstall (requires T28)
// ─────────────────────────────────────────────────────────────────────────────

describe('Scenario 4 — init → uninstall: settings restored, data preserved (T28 ✅)', () => {
  it('runInit → runUninstall → CCM hook entries removed from settings.json', async () => {
    await runInit(opts())
    // Verify hooks are present before uninstall
    expect(parsedSettings()['hooks']).toBeDefined()

    const result = await runUninstall(opts())
    expect(result.errors).toHaveLength(0)
    expect(result.touched.length).toBeGreaterThanOrEqual(1)
    expect(result.touched[0]!.removedHooks).toBeGreaterThan(0)

    // After uninstall, CCM hook entries should be gone
    const after = parsedSettings()
    const hooks = after['hooks'] as Record<string, unknown> | undefined
    if (hooks !== undefined) {
      // If hooks key still exists, it must not contain any __ccm-tagged entries
      for (const eventEntries of Object.values(hooks)) {
        const entries = eventEntries as Array<{ hooks: Array<{ __ccm?: boolean }> }>
        for (const entry of entries) {
          for (const hook of entry.hooks) {
            expect(hook.__ccm).not.toBe(true)
          }
        }
      }
    }
  })

  it('runUninstall preserves ~/.ccm/data/ (sessions + install-state)', async () => {
    await runInit(opts())
    await runUninstall(opts())
    // Data directory still exists after uninstall
    expect(existsSync(p().dataDir)).toBe(true)
    expect(existsSync(p().installStatePath)).toBe(true)
    expect(existsSync(p().authTokenPath)).toBe(true)
  })

  it('runUninstall preserves unknown keys in settings.json (ADR-007)', async () => {
    seedSettingsWithUnknownKeys()
    await runInit(opts())
    await runUninstall(opts())
    assertUnknownKeysPreserved()
  })

  it('runUninstall → settings.json is still valid JSON after removal', async () => {
    await runInit(opts())
    await runUninstall(opts())
    expect(() => JSON.parse(rawSettings())).not.toThrow()
  })

  it('known keys (model, theme) survive uninstall (ADR-007)', async () => {
    seedSettingsWithUnknownKeys({ model: 'claude-sonnet-4-5' })
    await runInit(opts())
    await runUninstall(opts())
    const after = parsedSettings()
    expect(after['theme']).toBe('dark')
    expect(after['model']).toBe('claude-sonnet-4-5')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Scenario 5 — init → destroy (requires T28)
// ─────────────────────────────────────────────────────────────────────────────

describe('Scenario 5 — init → destroy: complete removal (T28 ✅)', () => {
  it('runDestroy without --yes and wrong confirm string → cancelled, ~./ccm still exists', async () => {
    await runInit(opts())
    const { Readable } = await import('node:stream')
    const stdin = Readable.from(['wrong-string\n'])
    const out = { write: () => true } as unknown as NodeJS.WritableStream
    const result = await runDestroy({ home, stdin, stdout: out })
    expect(result.cancelled).toBe('no_confirm')
    expect(existsSync(p().ccmRoot)).toBe(true)
  })

  it('runDestroy({yes: true, skipSleep: true}) → ~/.ccm/ removed', async () => {
    await runInit(opts())
    const ccmRoot = p().ccmRoot
    expect(existsSync(ccmRoot)).toBe(true)

    const result = await runDestroy({ home, yes: true, skipSleep: true })
    expect(result.cancelled).toBeUndefined()
    expect(existsSync(ccmRoot)).toBe(false)
  })

  it('destroy → settings.json still exists (CCM hooks removed, file preserved)', async () => {
    seedSettingsWithUnknownKeys()
    await runInit(opts())
    await runDestroy({ home, yes: true, skipSleep: true })
    // settings.json persists — destroy only removes ~/.ccm/, not user data
    expect(existsSync(p().claudeSettingsPath)).toBe(true)
  })

  it('destroy → unknown keys in settings.json preserved (ADR-007)', async () => {
    seedSettingsWithUnknownKeys()
    await runInit(opts())
    await runDestroy({ home, yes: true, skipSleep: true })
    assertUnknownKeysPreserved()
  })

  it('destroy result includes pre-destroy summary', async () => {
    await runInit(opts())
    const result = await runDestroy({ home, yes: true, skipSleep: true })
    expect(typeof result.summary.sessions).toBe('number')
    expect(typeof result.summary.plans).toBe('number')
    expect(typeof result.summary.backups).toBe('number')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Scenario 6 — init → hook fire → event in DB (requires T27 + T29)
// ─────────────────────────────────────────────────────────────────────────────

describe('Scenario 6 — init → hook fire → event in DB (T27+T29 pending)', () => {
  it.todo('runInit → server up → POST /hooks/session-start with auth token → 200')
  it.todo('after hook POST → DB has 1 sessions row with correct session_id')
  it.todo('hook fired without auth → 200 (hooks are public per ADR-003)')
})

// ─────────────────────────────────────────────────────────────────────────────
// Scenario 7 — doctor exit codes (requires T27 + T28)
// ─────────────────────────────────────────────────────────────────────────────

describe('Scenario 7 — doctor exit codes: 0 / 1 / 2 (T28 ✅)', () => {
  it('runInit + server down → doctor exitCode === 1, server check = warn', async () => {
    await runInit(opts())
    const report = await runDoctor({ home, origin: 'http://127.0.0.1:65533', timeoutMs: 200 })
    expect(report.exitCode).toBe(1)
    const serverCheck = report.checks.find((c) => c.name === 'server')
    expect(serverCheck?.status).toBe('warn')
  })

  it('before init → doctor reports missing ccm-root as fail, exitCode === 2', async () => {
    const report = await runDoctor({ home, origin: 'http://127.0.0.1:65533', timeoutMs: 200 })
    expect(report.exitCode).toBe(2)
    const rootCheck = report.checks.find((c) => c.name === 'ccm-root')
    expect(rootCheck?.status).toBe('fail')
  })

  it('all doctor checks run even if some fail (no short-circuit)', async () => {
    const report = await runDoctor({ home, origin: 'http://127.0.0.1:65533', timeoutMs: 200 })
    // Multiple checks expected (ccm-root, auth-token, settings-valid, server-health, etc.)
    expect(report.checks.length).toBeGreaterThanOrEqual(3)
  })

  it('doctor report has correct shape: checks[], overallStatus, exitCode', async () => {
    await runInit(opts())
    const report = await runDoctor({ home, origin: 'http://127.0.0.1:65533', timeoutMs: 200 })
    expect(Array.isArray(report.checks)).toBe(true)
    expect(['pass', 'warn', 'fail']).toContain(report.overallStatus)
    expect([0, 1, 2]).toContain(report.exitCode)
    for (const check of report.checks) {
      expect(typeof check.name).toBe('string')
      expect(['pass', 'warn', 'fail']).toContain(check.status)
      expect(typeof check.message).toBe('string')
    }
  })

  it('runInit (clean state) → doctor has no fail checks (exitCode 0 or 1)', async () => {
    await runInit(opts())
    const report = await runDoctor({ home, origin: 'http://127.0.0.1:65533', timeoutMs: 200 })
    // With no server, exitCode is 1 (warn). No fails on init-complete state.
    expect(report.exitCode).not.toBe(2)
    expect(report.checks.some((c) => c.status === 'fail')).toBe(false)
  })

  it.todo('malformed settings.json → doctor reports settingsValid fail → exitCode 2')
})

// ─────────────────────────────────────────────────────────────────────────────
// Scenario 8 — settings round-trip: 5 unknown keys survive init→uninstall
// T26 ✅ (init phase) / T28 pending (uninstall phase)
// ─────────────────────────────────────────────────────────────────────────────

describe('Scenario 8 — settings round-trip: 5 unknown keys (ADR-007)', () => {
  it('existing settings.json with 5 unknown keys → runInit → all 5 still present', async () => {
    seedSettingsWithUnknownKeys()
    await runInit(opts())
    assertUnknownKeysPreserved()
  })

  it('known keys in existing settings.json also survive runInit', async () => {
    seedSettingsWithUnknownKeys({ theme: 'dark' })
    await runInit(opts())
    const settings = parsedSettings()
    expect(settings['theme']).toBe('dark')
  })

  it('5× runInit with unknown keys → all 5 still present after each run', async () => {
    seedSettingsWithUnknownKeys()
    for (let i = 0; i < 5; i++) {
      await runInit(opts())
      assertUnknownKeysPreserved()
    }
  })

  it('CCM hook entries added without removing existing content', async () => {
    seedSettingsWithUnknownKeys()
    await runInit(opts())
    const settings = parsedSettings()
    // Unknown keys survived AND hooks were added
    assertUnknownKeysPreserved()
    expect(settings['hooks']).toBeDefined()
  })

  it('runInit → runUninstall → all 5 unknown keys still present (ADR-007 full round-trip)', async () => {
    seedSettingsWithUnknownKeys()
    await runInit(opts())
    await runUninstall(opts())
    assertUnknownKeysPreserved()
  })

  it('nested unknown objects survive init→uninstall verbatim', async () => {
    // _ccmSmoke3 is { nested: true, arr: [1,2,3] } — verify deep equality
    seedSettingsWithUnknownKeys()
    await runInit(opts())
    await runUninstall(opts())
    const settings = parsedSettings()
    expect(settings['_ccmSmoke3']).toEqual({ nested: true, arr: [1, 2, 3] })
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// CLI unit helpers — T26 ✅
// ─────────────────────────────────────────────────────────────────────────────

describe('CLI unit helpers — loadAuthToken / loadInstallState (T26)', () => {
  it('loadAuthToken returns null when auth-token file is missing', () => {
    expect(loadAuthToken(opts())).toBeNull()
  })

  it('loadAuthToken returns token string after ensureAuthToken creates it', () => {
    const token = ensureAuthToken(opts())
    expect(typeof token).toBe('string')
    expect(token.length).toBeGreaterThan(0)
    expect(loadAuthToken(opts())).toBe(token)
  })

  it('ensureAuthToken is idempotent: returns same token on repeated calls', () => {
    const t1 = ensureAuthToken(opts())
    const t2 = ensureAuthToken(opts())
    const t3 = ensureAuthToken(opts())
    expect(t1).toBe(t2)
    expect(t2).toBe(t3)
  })

  it('auth-token file created with mode 0600', () => {
    ensureAuthToken(opts())
    const mode = statSync(p().authTokenPath).mode & 0o777
    expect(mode).toBe(0o600)
  })

  it('loadAuthToken self-heals 0644 → 0600 permissions', () => {
    ensureAuthToken(opts())
    chmodSync(p().authTokenPath, 0o644)
    loadAuthToken(opts()) // triggers self-heal
    expect(statSync(p().authTokenPath).mode & 0o777).toBe(0o600)
  })

  it('loadInstallState returns null when file is missing', () => {
    expect(loadInstallState(opts())).toBeNull()
  })

  it('loadInstallState returns null for corrupt JSON (self-heal)', () => {
    mkdirSync(p().dataDir, { recursive: true })
    writeFileSync(p().installStatePath, '{not valid json', 'utf-8')
    expect(loadInstallState(opts())).toBeNull()
  })

  it('saveInstallState + loadInstallState round-trip correctly', () => {
    const state: InstallState = {
      version: 1,
      installedAt: 1_700_000_000_000,
      scopes: [{ scope: 'user', path: '/tmp/settings.json', hooks: ['SessionStart'] }],
      pluginInstalled: true,
    }
    saveInstallState(state, opts())
    const loaded = loadInstallState(opts())
    expect(loaded).not.toBeNull()
    expect(loaded!.version).toBe(1)
    expect(loaded!.installedAt).toBe(1_700_000_000_000)
    expect(loaded!.pluginInstalled).toBe(true)
    expect(loaded!.scopes[0]!.scope).toBe('user')
    expect(loaded!.scopes[0]!.hooks).toContain('SessionStart')
  })

  it('InstallState version: 1 is written by runInit', async () => {
    await runInit(opts())
    const state = loadInstallState(opts())
    expect(state?.version).toBe(1)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Hook template tests (T29 pending)
// ─────────────────────────────────────────────────────────────────────────────

describe('Hook script templates (T29 ✅)', () => {
  const TEMPLATE_VARS: TemplateVars = {
    HOOK_NAME: 'SessionStart',
    HOOK_PATH: '/tmp/ccm-test/SessionStart.sh',
    SERVER_URL: 'http://127.0.0.1:3456',
    AUTH_TOKEN: 'test-token-uuid',
    TIMEOUT_MS: 2_000,
  }

  // Sprint 8E: reduced to 1 (SessionStart only). Tracing pipeline replaces others.
  it('HOOK_EVENTS contains exactly 1 entry', () => {
    expect(HOOK_EVENTS).toHaveLength(1)
  })

  it('CCM_HOOK_EVENTS contains SessionStart (the only remaining hook)', () => {
    expect((CCM_HOOK_EVENTS as readonly string[]).includes('SessionStart')).toBe(true)
    expect(CCM_HOOK_EVENTS).toHaveLength(1)
  })

  it('renderTemplate produces bash with all {{TOKENS}} replaced', () => {
    const script = renderTemplate('SessionStart', TEMPLATE_VARS)
    expect(script).not.toContain('{{')
    expect(script).not.toContain('}}')
    expect(script).toContain(TEMPLATE_VARS.SERVER_URL)
    expect(script).toContain(TEMPLATE_VARS.AUTH_TOKEN)
    expect(script).toContain(String(TEMPLATE_VARS.TIMEOUT_MS))
  })

  it('rendered script contains `|| true` fail-safe (ADR-003)', () => {
    const script = renderTemplate('SessionStart', TEMPLATE_VARS)
    expect(script).toContain('|| true')
  })

  it('rendered script has a shebang line', () => {
    const script = renderTemplate('SessionStart', TEMPLATE_VARS)
    expect(script.startsWith('#!/')).toBe(true)
  })

  it('generateHookScripts creates 1 .sh file in ~/.ccm/hooks/ (Sprint 8E: SessionStart only)', async () => {
    await runInit(opts())
    const authToken = loadAuthToken(opts())!
    const result = generateHookScripts({ home, authToken })
    expect(result.scriptPaths).toHaveLength(1)
    for (const scriptPath of result.scriptPaths) {
      expect(scriptPath.endsWith('.sh')).toBe(true)
      expect(existsSync(scriptPath)).toBe(true)
    }
  })

  it('generateHookScripts is idempotent (byte-identical re-runs)', async () => {
    await runInit(opts())
    const authToken = loadAuthToken(opts())!
    const r1 = generateHookScripts({ home, authToken })
    const contents1 = r1.scriptPaths.map((sp) => readFileSync(sp, 'utf-8'))
    const r2 = generateHookScripts({ home, authToken })
    const contents2 = r2.scriptPaths.map((sp) => readFileSync(sp, 'utf-8'))
    expect(contents1).toEqual(contents2)
  })

  it('shellcheck passes on all 9 generated scripts (skip if shellcheck not installed)', async () => {
    await runInit(opts())
    const authToken = loadAuthToken(opts())!
    const result = generateHookScripts({ home, authToken })
    for (const scriptPath of result.scriptPaths) {
      const shResult = await shellcheck(scriptPath)
      if (shResult === null) {
        // shellcheck not installed — skip gracefully (warn, not fail)
        console.warn(`[T30] shellcheck not installed — skipping check for ${scriptPath}`)
      } else {
        expect(shResult, `shellcheck failed for ${scriptPath}: ${shResult}`).toBe('')
      }
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Defensive cases
// ─────────────────────────────────────────────────────────────────────────────

describe('Defensive cases', () => {
  it('init with no existing ~/.claude/ → creates directory, no error', async () => {
    expect(existsSync(p().claudeDir)).toBe(false)
    await expect(runInit(opts())).resolves.toBeDefined()
    expect(existsSync(p().claudeDir)).toBe(true)
  })

  it('init with no existing settings.json → creates valid JSON with hooks', async () => {
    expect(existsSync(p().claudeSettingsPath)).toBe(false)
    await runInit(opts())
    expect(existsSync(p().claudeSettingsPath)).toBe(true)
    expect(() => JSON.parse(rawSettings())).not.toThrow()
  })

  it('init self-heals a corrupt install-state.json (treats as absent → firstRun=true)', async () => {
    await runInit(opts()) // first run
    writeFileSync(p().installStatePath, '{corrupt}', 'utf-8') // corrupt it
    const r = await runInit(opts()) // second run should self-heal
    expect(r.firstRun).toBe(true)
    expect(loadInstallState(opts())).not.toBeNull()
  })

  it('ccm init: mcpServers.ccm added + existing other-server entries preserved (ADR-007 deep-merge)', async () => {
    // Pre-seed settings.json with an existing MCP server entry (another tool)
    const { mkdirSync: mkdir_, writeFileSync: write_ } = await import('node:fs')
    mkdir_(p().claudeDir, { recursive: true })
    write_(
      p().claudeSettingsPath,
      JSON.stringify(
        {
          mcpServers: {
            'my-other-tool': { type: 'stdio', command: 'my-tool', args: ['--serve'] },
          },
        },
        null,
        2,
      ),
    )

    await runInit(opts())

    const settings = JSON.parse(rawSettings())
    // 'ccm' entry must be added
    expect(settings.mcpServers?.ccm).toBeDefined()
    expect(settings.mcpServers.ccm.url).toContain('/mcp')
    // Pre-existing 'my-other-tool' entry MUST NOT be dropped (ADR-007)
    expect(settings.mcpServers['my-other-tool']).toBeDefined()
    expect(settings.mcpServers['my-other-tool'].command).toBe('my-tool')
  })

  it('ccm init: mcpServers.ccm idempotent — re-running does not duplicate or corrupt', async () => {
    await runInit(opts())
    await runInit(opts()) // second run

    const settings = JSON.parse(rawSettings())
    // Should only have one 'ccm' entry (not a nested ccm.ccm)
    expect(settings.mcpServers?.ccm?.url).toContain('/mcp')
    expect(settings.mcpServers?.ccm?.ccm).toBeUndefined()
  })

  it.todo('init with permission denied on ~/.claude/ → clear error + exit code 2 (T28)')
  it.todo('destroy --yes flag → works without TTY (CI mode, !isTTY) (T28)')
})
