// Hook template tests — Sprint 5 / T29.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  HOOK_EVENTS,
  HOOK_PATH_MAP,
  generateHookScripts,
  renderTemplate,
} from './hook-templates.js'
import { resolvePaths } from './paths.js'

let home: string

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'ccm-t29-'))
})

afterEach(() => {
  rmSync(home, { recursive: true, force: true })
})

const baseVars = {
  HOOK_NAME: 'SessionStart',
  HOOK_PATH: 'session-start',
  SERVER_URL: 'http://127.0.0.1:3456',
  AUTH_TOKEN: 'tok-abc-1234',
  TIMEOUT_MS: 2_000,
}

// ───────────────────────────────────────────────────────────────────────────

describe('renderTemplate', () => {
  it('substitutes every {{TOKEN}} placeholder', () => {
    const out = renderTemplate('SessionStart', baseVars)
    expect(out).toContain('http://127.0.0.1:3456/hooks/session-start')
    expect(out).toContain('CCM_TOKEN="tok-abc-1234"')
    expect(out).toContain('CCM_TIMEOUT_MS=2000')
    expect(out).toContain('# CCM hook: SessionStart')
    // No unsubstituted tokens remain.
    expect(out).not.toMatch(/\{\{[A-Z_]+\}\}/)
  })

  it('throws on a missing template var', () => {
    expect(() =>
      renderTemplate('SessionStart', {
        ...baseVars,
        AUTH_TOKEN: undefined as unknown as string,
      }),
    ).toThrow(/AUTH_TOKEN/)
  })
})

// ───────────────────────────────────────────────────────────────────────────

describe('generateHookScripts', () => {
  it('writes one .sh file per CCM_HOOK_EVENT (mode 0755)', () => {
    const result = generateHookScripts({ home, authToken: 'tok' })
    expect(result.scriptPaths).toHaveLength(HOOK_EVENTS.length)
    for (const event of HOOK_EVENTS) {
      const path = join(resolvePaths({ home }).hooksDir, `${event}.sh`)
      expect(existsSync(path)).toBe(true)
      expect(statSync(path).mode & 0o777).toBe(0o755)
      // The path-map URL is in the file.
      expect(readFileSync(path, 'utf-8')).toContain(`/hooks/${HOOK_PATH_MAP[event]}`)
    }
  })

  it('is idempotent: byte-identical files across re-runs with the same inputs', () => {
    const r1 = generateHookScripts({ home, authToken: 'same-token', timeoutMs: 1500 })
    const before = r1.scriptPaths.map((p) => readFileSync(p, 'utf-8'))
    generateHookScripts({ home, authToken: 'same-token', timeoutMs: 1500 })
    const after = r1.scriptPaths.map((p) => readFileSync(p, 'utf-8'))
    expect(after).toEqual(before)
  })

  it('rotating the auth token re-renders the script body', () => {
    generateHookScripts({ home, authToken: 'old' })
    const before = readFileSync(join(resolvePaths({ home }).hooksDir, 'SessionStart.sh'), 'utf-8')
    expect(before).toContain('CCM_TOKEN="old"')
    generateHookScripts({ home, authToken: 'new' })
    const after = readFileSync(join(resolvePaths({ home }).hooksDir, 'SessionStart.sh'), 'utf-8')
    expect(after).toContain('CCM_TOKEN="new"')
    expect(after).not.toContain('"old"')
  })

  it('every generated script has bash shebang + set -u + curl + || true', () => {
    generateHookScripts({ home, authToken: 'tok' })
    for (const event of HOOK_EVENTS) {
      const body = readFileSync(join(resolvePaths({ home }).hooksDir, `${event}.sh`), 'utf-8')
      expect(body.startsWith('#!/usr/bin/env bash')).toBe(true)
      expect(body).toContain('set -u')
      expect(body).toContain('curl')
      expect(body).toContain('|| true') // ADR-003 fail-safe
      expect(body).toContain('--max-time')
      // Output suppression so server response never leaks.
      expect(body).toContain('>/dev/null 2>&1')
    }
  })
})

// ───────────────────────────────────────────────────────────────────────────

describe('shell syntax', () => {
  it('every generated script passes `bash -n` syntax check', () => {
    generateHookScripts({ home, authToken: 'tok' })
    for (const event of HOOK_EVENTS) {
      const path = join(resolvePaths({ home }).hooksDir, `${event}.sh`)
      const result = spawnSync('bash', ['-n', path], { encoding: 'utf-8' })
      expect(result.status, `bash -n ${path}: ${result.stderr}`).toBe(0)
    }
  })

  it('shellcheck passes on every script (skipped if shellcheck not installed)', () => {
    const have = spawnSync('which', ['shellcheck']).status === 0
    if (!have) {
      // CI installs shellcheck via apt-get; locally it may not be present.
      // The bash -n check above provides a baseline syntax guarantee.
      return
    }
    generateHookScripts({ home, authToken: 'tok' })
    for (const event of HOOK_EVENTS) {
      const path = join(resolvePaths({ home }).hooksDir, `${event}.sh`)
      const r = spawnSync('shellcheck', ['--severity=warning', path], {
        encoding: 'utf-8',
      })
      expect(r.status, `shellcheck ${path}: ${r.stdout}\n${r.stderr}`).toBe(0)
    }
  })

  it('script exits 0 when the curl target is unreachable (ADR-003 fail-safe)', () => {
    // Generate a script that points at a deliberately unreachable port.
    generateHookScripts({
      home,
      authToken: 'tok',
      serverUrl: 'http://127.0.0.1:65535', // closed port
      timeoutMs: 500,
    })
    const path = join(resolvePaths({ home }).hooksDir, 'SessionStart.sh')
    chmodSync(path, 0o755)
    // Feed a valid JSON body via stdin and expect exit 0 even though curl fails.
    const result = spawnSync('bash', [path], {
      encoding: 'utf-8',
      input: JSON.stringify({ sessionId: 'sess_test' }),
      timeout: 5_000,
    })
    expect(result.status).toBe(0)
    expect(result.stdout).toBe('') // server response muted
  })

  it('script does not require jq', () => {
    generateHookScripts({ home, authToken: 'tok' })
    for (const event of HOOK_EVENTS) {
      const body = readFileSync(join(resolvePaths({ home }).hooksDir, `${event}.sh`), 'utf-8')
      expect(body).not.toMatch(/\bjq\b/)
    }
  })
})

// Unused imports kept for future tier-1 hook tests.
void execFileSync
