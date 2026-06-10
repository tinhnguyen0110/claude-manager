// `ccm init` integration tests — Sprint 5 / T26.
//
// Each test isolates state in a temp directory passed via `home`. We never
// touch the user's real ~/.ccm or ~/.claude.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInit, CCM_HOOK_EVENTS } from './init.js'
import { loadAuthToken } from '../lib/auth-token.js'
import { loadInstallState } from '../lib/install-state.js'
import { resolvePaths } from '../lib/paths.js'

let home: string

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'ccm-init-'))
})

afterEach(() => {
  // Restore writability before cleanup in case a test chmod'd things.
  try {
    chmodSync(join(home, '.claude'), 0o755)
  } catch {
    /* may not exist */
  }
  rmSync(home, { recursive: true, force: true })
})

function paths() {
  return resolvePaths({ home })
}
function readSettings() {
  return readFileSync(paths().claudeSettingsPath, 'utf-8')
}

// ───────────────────────────────────────────────────────────────────────────

describe('runInit — first run', () => {
  it('creates ~/.ccm/, plugin/, hooks/, data/ and writes auth token + install-state', async () => {
    const result = await runInit({ home })
    const p = paths()

    expect(existsSync(p.ccmRoot)).toBe(true)
    expect(existsSync(p.dataDir)).toBe(true)
    expect(existsSync(p.pluginDir)).toBe(true)
    expect(existsSync(p.hooksDir)).toBe(true)

    expect(result.firstRun).toBe(true)
    expect(result.authToken).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    )
    expect(result.scopesTouched).toEqual(['user'])
    expect(result.hookScriptPaths).toHaveLength(CCM_HOOK_EVENTS.length)

    const tokenStat = statSync(p.authTokenPath)
    expect(tokenStat.mode & 0o777).toBe(0o600)

    const state = loadInstallState({ home })
    expect(state?.version).toBe(1)
    expect(state?.pluginInstalled).toBe(true)
    expect(state?.scopes[0]?.scope).toBe('user')
    expect(state?.scopes[0]?.hooks.sort()).toEqual([...CCM_HOOK_EVENTS].sort())
  })

  it('writes hook entries into ~/.claude/settings.json under the user scope', async () => {
    await runInit({ home })
    const settings = JSON.parse(readSettings())
    expect(settings.hooks).toBeDefined()
    for (const event of CCM_HOOK_EVENTS) {
      expect(settings.hooks[event]).toBeDefined()
      const cmd = settings.hooks[event][0].hooks[0].command as string
      expect(cmd.endsWith(`/${event}.sh`)).toBe(true)
      expect(settings.hooks[event][0].hooks[0].__ccm).toBe(true)
    }
  })

  it('creates ~/.claude/ when it does not exist (fresh user)', async () => {
    expect(existsSync(join(home, '.claude'))).toBe(false)
    await runInit({ home })
    expect(existsSync(join(home, '.claude'))).toBe(true)
  })

  it('lays down the plugin skeleton with stub files', async () => {
    await runInit({ home })
    const p = paths()
    expect(existsSync(join(p.pluginDir, '.claude-plugin', 'plugin.json'))).toBe(true)
    expect(existsSync(join(p.pluginDir, 'agents', 'ccm-assistant.md'))).toBe(true)
    expect(existsSync(join(p.pluginDir, 'skills', 'ccm-status', 'SKILL.md'))).toBe(true)
    expect(existsSync(join(p.pluginDir, 'hooks', 'hooks.json'))).toBe(true)
  })
})

describe('runInit — idempotency', () => {
  it('5× re-runs yield byte-identical settings.json + install-state.json + auth token', async () => {
    const r1 = await runInit({ home })
    const settingsAfter1 = readSettings()
    const stateAfter1 = readFileSync(paths().installStatePath, 'utf-8')
    const tokenAfter1 = r1.authToken

    for (let i = 0; i < 4; i++) {
      const r = await runInit({ home })
      expect(r.authToken).toBe(tokenAfter1)
      expect(r.firstRun).toBe(false)
    }
    const settingsAfterN = readSettings()
    const stateAfterN = readFileSync(paths().installStatePath, 'utf-8')

    expect(settingsAfterN).toBe(settingsAfter1)
    expect(stateAfterN).toBe(stateAfter1)
    expect(loadAuthToken({ home })).toBe(tokenAfter1)
  })

  it('does NOT regenerate the auth token across re-runs', async () => {
    const a = await runInit({ home })
    const b = await runInit({ home })
    const c = await runInit({ home })
    expect(a.authToken).toBe(b.authToken)
    expect(b.authToken).toBe(c.authToken)
  })
})

describe('runInit — preserves user state', () => {
  it('preserves unknown top-level keys in existing settings.json (ADR-007 round-trip)', async () => {
    // Seed an existing settings.json with both known + unknown keys.
    const claudeDir = join(home, '.claude')
    mkdirSync(claudeDir, { recursive: true })
    writeFileSync(
      join(claudeDir, 'settings.json'),
      JSON.stringify(
        {
          theme: 'dark',
          skipDangerousModePermissionPrompt: true, // unknown / undocumented
          customInternalKey: { nested: ['v'] }, // unknown
        },
        null,
        2,
      ) + '\n',
      'utf-8',
    )

    await runInit({ home })

    const after = JSON.parse(readSettings())
    expect(after.theme).toBe('dark')
    expect(after.skipDangerousModePermissionPrompt).toBe(true)
    expect(after.customInternalKey).toEqual({ nested: ['v'] })
    // Hooks added without removing prior content.
    expect(after.hooks?.SessionStart).toBeDefined()
  })

  it('does NOT overwrite plugin skeleton files that the user has edited', async () => {
    await runInit({ home }) // first run lays down the stubs
    const customAgentPath = join(paths().pluginDir, 'agents', 'ccm-assistant.md')
    const userEdit = '# my custom agent\n\nUser hand-edited this file.\n'
    writeFileSync(customAgentPath, userEdit, 'utf-8')

    await runInit({ home }) // second run must not stomp the user edit

    expect(readFileSync(customAgentPath, 'utf-8')).toBe(userEdit)
  })

  it('self-heals a corrupt install-state.json (treats as absent, regenerates)', async () => {
    await runInit({ home })
    writeFileSync(paths().installStatePath, '{not valid json', 'utf-8')
    const result = await runInit({ home })
    // firstRun=true because the prior state was unreadable.
    expect(result.firstRun).toBe(true)
    expect(loadInstallState({ home })).not.toBeNull()
  })
})

describe('runInit — auth token mode self-heal', () => {
  it('tightens an existing token from 0644 → 0600', async () => {
    await runInit({ home })
    chmodSync(paths().authTokenPath, 0o644)
    // Loading via loadAuthToken should self-heal mode bits.
    const token = loadAuthToken({ home })
    expect(token).toBeTruthy()
    expect(statSync(paths().authTokenPath).mode & 0o777).toBe(0o600)
  })
})
