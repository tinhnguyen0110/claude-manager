// Settings reader tests — Sprint 3 / T16.
// Covers every case from the dispatch + a few belt-and-braces edges. Uses a
// per-test temp dir for filesystem cases so the global ~/.claude is never
// touched.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  readSettingsJson,
  resolveSettingsPath,
  SettingsParseError,
  splitKnownUnknown,
} from './reader.js'
import {
  KNOWN_ENV_KEYS,
  KNOWN_FIELDS,
  KNOWN_FIELD_COUNT,
  KNOWN_FIELD_LIST,
} from './known-fields.js'

let tmp: string

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'ccm-reader-'))
})

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true })
})

function writeProjectSettings(content: string) {
  const dir = join(tmp, '.claude')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'settings.json'), content, 'utf-8')
}

function writeLocalSettings(content: string) {
  const dir = join(tmp, '.claude')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'settings.local.json'), content, 'utf-8')
}

describe('KNOWN_FIELD_LIST', () => {
  it('contains every documented spec §7 top-level field', () => {
    const required = [
      'model',
      'availableModels',
      'modelOverrides',
      'advisorModel',
      'env',
      'apiKeyHelper',
      'awsCredentialExport',
      'awsAuthRefresh',
      'gcpAuthRefresh',
      'effortLevel',
      'alwaysThinkingEnabled',
      'fastMode',
      'autoMemoryEnabled',
      'autoMemoryDirectory',
      'autoDreamEnabled',
      'cleanupPeriodDays',
      'plansDirectory',
      'defaultShell',
      'language',
      'theme',
      'spinnerTipsEnabled',
      'prefersReducedMotion',
      'syntaxHighlightingDisabled',
      'terminalTitleFromRename',
      'autoUpdatesChannel',
      'minimumVersion',
      'attribution',
      'includeGitInstructions',
      'respectGitignore',
      'disableAllHooks',
      'feedbackSurveyRate',
      'enabledPlugins',
      'extraKnownMarketplaces',
      'statusLine',
      'hooks',
    ]
    for (const k of required) expect(KNOWN_FIELDS.has(k)).toBe(true)
    expect(KNOWN_FIELD_COUNT).toBeGreaterThanOrEqual(required.length)
  })

  it('declares the documented env keys (subset check)', () => {
    expect(KNOWN_ENV_KEYS.has('ANTHROPIC_API_KEY')).toBe(true)
    expect(KNOWN_ENV_KEYS.has('ANTHROPIC_BASE_URL')).toBe(true)
    expect(KNOWN_ENV_KEYS.has('API_TIMEOUT_MS')).toBe(true)
    expect(KNOWN_ENV_KEYS.has('CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC')).toBe(true)
    expect(KNOWN_ENV_KEYS.has('TOTALLY_MADE_UP_KEY')).toBe(false)
  })

  // Regression — `KNOWN_FIELD_LIST` is built on `Object.create(null)` so that
  // `KNOWN_FIELD_LIST['__proto__']` (or any prototype-shadow name) cannot
  // return an inherited member. Sprint 3 fixed two related bugs in writer;
  // this guards against either base or schema being silently restored to
  // Object.prototype.
  it('KNOWN_FIELD_LIST does NOT carry Object.prototype members', () => {
    expect(KNOWN_FIELD_LIST['__proto__']).toBeUndefined()
    expect(KNOWN_FIELD_LIST['valueOf']).toBeUndefined()
    expect(KNOWN_FIELD_LIST['toString']).toBeUndefined()
    expect(KNOWN_FIELD_LIST['hasOwnProperty']).toBeUndefined()
    expect(Object.getPrototypeOf(KNOWN_FIELD_LIST)).toBe(null)
  })
})

describe('resolveSettingsPath', () => {
  it('resolves global → ~/.claude/settings.json', () => {
    const path = resolveSettingsPath('global', { home: '/home/x' })
    expect(path).toBe('/home/x/.claude/settings.json')
  })
  it('resolves user (alias of global) → ~/.claude/settings.json', () => {
    // The OpenAPI / public API exposes `'user'`; reader/writer accept both
    // `'user'` and `'global'` as the same path. This test locks the alias.
    const userPath = resolveSettingsPath('user', { home: '/home/x' })
    const globalPath = resolveSettingsPath('global', { home: '/home/x' })
    expect(userPath).toBe('/home/x/.claude/settings.json')
    expect(userPath).toBe(globalPath)
  })
  it('resolves project → <cwd>/.claude/settings.json', () => {
    const path = resolveSettingsPath('project', { cwd: '/srv/proj' })
    expect(path).toBe('/srv/proj/.claude/settings.json')
  })
  it('resolves local → <cwd>/.claude/settings.local.json', () => {
    const path = resolveSettingsPath('local', { cwd: '/srv/proj' })
    expect(path).toBe('/srv/proj/.claude/settings.local.json')
  })
})

describe('readSettingsJson — file lifecycle', () => {
  it('returns empty result when the file is missing', async () => {
    const result = await readSettingsJson('project', { cwd: tmp })
    expect(result.fileExists).toBe(false)
    expect(result.known).toEqual({})
    expect(result.unknown).toEqual({})
    expect(result.rawText).toBe('{}')
  })

  it('returns empty result for a whitespace-only file (no error)', async () => {
    writeProjectSettings('   \n\t  ')
    const result = await readSettingsJson('project', { cwd: tmp })
    expect(result.fileExists).toBe(true)
    expect(result.known).toEqual({})
    expect(result.unknown).toEqual({})
  })

  it('round-trips rawText byte-exactly (preserves formatting)', async () => {
    const raw = '{\n  "theme": "dark",\n  "model": "sonnet"\n}\n'
    writeProjectSettings(raw)
    const result = await readSettingsJson('project', { cwd: tmp })
    expect(result.rawText).toBe(raw)
  })

  it('reads the local-scope path correctly', async () => {
    writeLocalSettings('{"theme":"light"}')
    const result = await readSettingsJson('local', { cwd: tmp })
    expect(result.known).toEqual({ theme: 'light' })
  })
})

describe('readSettingsJson — JSON parse errors', () => {
  it('throws SettingsParseError with line/col on malformed JSON', async () => {
    // Position-of-error is on line 2, column ~10 (the `}` is missing).
    const raw = '{\n  "theme": "dark",\n  "broken": '
    writeProjectSettings(raw)
    await expect(readSettingsJson('project', { cwd: tmp })).rejects.toMatchObject({
      name: 'SettingsParseError',
    })
    try {
      await readSettingsJson('project', { cwd: tmp })
    } catch (err) {
      expect(err).toBeInstanceOf(SettingsParseError)
      const e = err as SettingsParseError
      expect(e.line).toBeGreaterThanOrEqual(1)
      expect(e.column).toBeGreaterThanOrEqual(1)
      expect(e.path.endsWith('.claude/settings.json')).toBe(true)
      // Message should include the line/col tail we appended.
      expect(e.message).toMatch(/line \d+, column \d+/)
    }
  })

  it('throws SettingsParseError when top level is not an object', async () => {
    writeProjectSettings('[1,2,3]')
    await expect(readSettingsJson('project', { cwd: tmp })).rejects.toMatchObject({
      name: 'SettingsParseError',
      message: expect.stringContaining('must be a JSON object'),
    })
  })

  // ADR-007 security exception — `__proto__` as a JSON key is rejected at the
  // read boundary. T18 fast-check found that allowing it through would
  // silently drop the value during writer's spread operations.
  it('rejects __proto__ at the top level (literal key) with code=unsafe_key', async () => {
    writeProjectSettings('{"__proto__": null}')
    try {
      await readSettingsJson('project', { cwd: tmp })
      expect.fail('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(SettingsParseError)
      const e = err as SettingsParseError
      expect(e.code).toBe('unsafe_key')
      expect(e.message).toMatch(/prototype pollution/i)
    }
  })

  it('rejects __proto__ nested at any depth', async () => {
    writeProjectSettings('{"hooks": {"PreToolUse": {"__proto__": {"x": 1}}}}')
    try {
      await readSettingsJson('project', { cwd: tmp })
      expect.fail('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(SettingsParseError)
      expect((err as SettingsParseError).code).toBe('unsafe_key')
    }
  })

  it('rejects __proto__ when written via unicode escapes', async () => {
    // __proto__ → "__proto__" after JSON parsing.
    // The pre-scan regex misses this (it sees a string, not the literal token),
    // but the post-parse own-property walk catches it.
    writeProjectSettings('{"\\u005f\\u005fproto\\u005f\\u005f": null}')
    try {
      await readSettingsJson('project', { cwd: tmp })
      expect.fail('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(SettingsParseError)
      expect((err as SettingsParseError).code).toBe('unsafe_key')
    }
  })

  it('rejects __proto__ inside an array element', async () => {
    writeProjectSettings('{"someList": [1, {"__proto__": null}, 3]}')
    await expect(readSettingsJson('project', { cwd: tmp })).rejects.toMatchObject({
      name: 'SettingsParseError',
      code: 'unsafe_key',
    })
  })
})

describe('splitKnownUnknown — top-level split', () => {
  it('all-known input yields empty unknown', () => {
    const result = splitKnownUnknown({
      theme: 'dark',
      model: 'sonnet',
      effortLevel: 'high',
    })
    expect(result.unknown).toEqual({})
    expect(result.known).toEqual({
      theme: 'dark',
      model: 'sonnet',
      effortLevel: 'high',
    })
  })

  it('all-unknown input yields empty known', () => {
    const result = splitKnownUnknown({
      skipDangerousModePermissionPrompt: true,
      agentPushNotifEnabled: false,
      'some.weird.key': 42,
    })
    expect(result.known).toEqual({})
    expect(result.unknown).toEqual({
      skipDangerousModePermissionPrompt: true,
      agentPushNotifEnabled: false,
      'some.weird.key': 42,
    })
  })

  it('mixed input partitions correctly', () => {
    const result = splitKnownUnknown({
      theme: 'dark',
      skipAutoPermissionPrompt: true,
      autoMemoryEnabled: true,
      'unknown-key-1': { nested: ['ok'] },
    })
    expect(result.known).toEqual({
      theme: 'dark',
      autoMemoryEnabled: true,
    })
    expect(result.unknown).toEqual({
      skipAutoPermissionPrompt: true,
      'unknown-key-1': { nested: ['ok'] },
    })
  })
})

describe('splitKnownUnknown — env recursive split (ADR-007)', () => {
  it('partitions env subkeys into known.env vs unknown.env', () => {
    const result = splitKnownUnknown({
      env: {
        ANTHROPIC_API_KEY: 'sk-redacted',
        ANTHROPIC_BASE_URL: 'https://api.x',
        CUSTOM_SOMETHING_NEW: 'preserve-me',
        MY_INTERNAL_FLAG: '1',
      },
    })
    expect(result.known.env).toEqual({
      ANTHROPIC_API_KEY: 'sk-redacted',
      ANTHROPIC_BASE_URL: 'https://api.x',
    })
    expect(result.unknown.env).toEqual({
      CUSTOM_SOMETHING_NEW: 'preserve-me',
      MY_INTERNAL_FLAG: '1',
    })
  })

  it('omits known.env when all env keys are unknown', () => {
    const result = splitKnownUnknown({
      env: { ONLY_UNKNOWN: 'x' },
    })
    expect(result.known.env).toBeUndefined()
    expect(result.unknown.env).toEqual({ ONLY_UNKNOWN: 'x' })
  })

  it('omits unknown.env when all env keys are known', () => {
    const result = splitKnownUnknown({
      env: { ANTHROPIC_API_KEY: 'sk' },
    })
    expect(result.known.env).toEqual({ ANTHROPIC_API_KEY: 'sk' })
    expect(result.unknown.env).toBeUndefined()
  })

  it('treats env=null and env=array as unknown (no recursive split)', () => {
    const r1 = splitKnownUnknown({ env: null })
    expect(r1.known.env).toBe(null)
    expect(r1.unknown).toEqual({})

    const r2 = splitKnownUnknown({ env: ['x', 'y'] })
    expect(r2.known.env).toEqual(['x', 'y'])
    expect(r2.unknown).toEqual({})
  })
})

describe('splitKnownUnknown — edge cases', () => {
  it('handles unicode keys', () => {
    const result = splitKnownUnknown({ 日本語キー: 'value', theme: 'dark' })
    expect(result.unknown).toEqual({ 日本語キー: 'value' })
    expect(result.known).toEqual({ theme: 'dark' })
  })

  it('handles deeply nested unknown values without flattening', () => {
    const deep = { a: { b: { c: { d: { e: 1 } } } } }
    const result = splitKnownUnknown({ veryNested: deep })
    expect(result.unknown.veryNested).toBe(deep)
  })

  it('handles very long string values without truncation', () => {
    const big = 'x'.repeat(50_000)
    const result = splitKnownUnknown({ unknownLong: big, theme: 'dark' })
    expect(result.unknown.unknownLong).toHaveLength(50_000)
    expect(result.known.theme).toBe('dark')
  })

  it('an empty input produces empty known/unknown', () => {
    const result = splitKnownUnknown({})
    expect(result.known).toEqual({})
    expect(result.unknown).toEqual({})
  })
})

describe('readSettingsJson — full pipeline', () => {
  it('combines top-level + env split correctly', async () => {
    writeProjectSettings(
      JSON.stringify(
        {
          model: 'sonnet',
          theme: 'dark-ansi',
          env: {
            ANTHROPIC_API_KEY: 'sk-1',
            CUSTOM_INTERNAL: 'survive',
          },
          weirdInternalKey: { x: 1 },
        },
        null,
        2,
      ),
    )
    const result = await readSettingsJson('project', { cwd: tmp })
    expect(result.known).toEqual({
      model: 'sonnet',
      theme: 'dark-ansi',
      env: { ANTHROPIC_API_KEY: 'sk-1' },
    })
    expect(result.unknown).toEqual({
      env: { CUSTOM_INTERNAL: 'survive' },
      weirdInternalKey: { x: 1 },
    })
  })

  it('union of (known ∪ unknown) keys preserves every top-level input key', async () => {
    const payload = {
      theme: 'dark',
      model: 'sonnet',
      env: { ANTHROPIC_API_KEY: 'sk', SOME_NEW_FLAG: '1' },
      undocumented_a: 1,
      undocumented_b: { x: true },
    }
    writeProjectSettings(JSON.stringify(payload))
    const r = await readSettingsJson('project', { cwd: tmp })
    const allTopLevel = new Set([...Object.keys(r.known), ...Object.keys(r.unknown)])
    for (const k of Object.keys(payload)) {
      expect(allTopLevel.has(k)).toBe(true)
    }
  })
})
