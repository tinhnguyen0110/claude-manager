/**
 * Real-world fixture regression suite — Sprint 3 / T19.
 *
 * Runtime: Bun (`bun test`) — required for real fs round-trips.
 *
 * Each fixture in `test/fixtures/settings/` represents a realistic
 * settings.json shape (user data, legacy formats, provider configs, etc.).
 * The suite proves that no real-world input can cause silent data loss.
 *
 * ─── STATUS ─────────────────────────────────────────────────────────────────
 * SCAFFOLDING PASS (T17 not yet landed):
 *   - Fixture loading + parsing tests run NOW against the reader (T16).
 *   - Round-trip write+read tests are `.todo()` until T17 lands.
 *   - Forward-compat tests are `.todo()`.
 *
 * Fill-in checklist (run when T17 lands):
 *   [ ] Import `writeSettingsJson` from writer.ts
 *   [ ] Implement `roundTripFixture()` helper
 *   [ ] Replace all `.todo()` with real assertions
 *   [ ] Add diff report on failure (see `formatDiff()` helper below)
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readdir, readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { join, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'

import { readSettingsJson, splitKnownUnknown, type ReadResult } from '../../src/settings/reader.js'
import { writeSettingsJson, type SettingsUpdate } from '../../src/settings/writer.js'

// ─── Fixture loader ───────────────────────────────────────────────────────────

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIXTURE_DIR = resolve(__dirname, '../fixtures/settings')

interface Fixture {
  name: string
  path: string
  raw: string
  parsed: Record<string, unknown>
}

/**
 * Load all JSON fixtures from the fixtures/settings directory.
 * Throws on any parse failure — fixture files must be valid JSON.
 */
async function loadFixtures(): Promise<Fixture[]> {
  const files = (await readdir(FIXTURE_DIR)).filter((f) => f.endsWith('.json')).sort()
  const fixtures: Fixture[] = []
  for (const file of files) {
    const path = join(FIXTURE_DIR, file)
    const raw = await readFile(path, 'utf-8')
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch (e) {
      throw new Error(`Fixture "${file}" is not valid JSON: ${String(e)}`)
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error(`Fixture "${file}" must be a JSON object at root, got ${typeof parsed}`)
    }
    fixtures.push({
      name: basename(file, '.json'),
      path,
      raw,
      parsed: parsed as Record<string, unknown>,
    })
  }
  return fixtures
}

// ─── Diff helper ─────────────────────────────────────────────────────────────

/** Return list of "/path: expected → actual" strings where a ≠ b. */
function jsonDiff(a: unknown, b: unknown, path = ''): string[] {
  if (JSON.stringify(a) === JSON.stringify(b)) return []
  if (
    typeof a !== 'object' ||
    a === null ||
    typeof b !== 'object' ||
    b === null ||
    Array.isArray(a) !== Array.isArray(b)
  ) {
    return [`${path || '/'}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`]
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const diffs: string[] = []
    const len = Math.max(a.length, b.length)
    for (let i = 0; i < len; i++) {
      diffs.push(...jsonDiff(a[i], b[i], `${path}[${i}]`))
    }
    return diffs
  }
  const diffs: string[] = []
  const aObj = a as Record<string, unknown>
  const bObj = b as Record<string, unknown>
  const allKeys = new Set([...Object.keys(aObj), ...Object.keys(bObj)])
  for (const k of allKeys) {
    diffs.push(...jsonDiff(aObj[k], bObj[k], `${path}/${k}`))
  }
  return diffs
}

/**
 * Produce a human-readable side-by-side diff of two JSON values.
 * Used in test failure messages to identify exactly which keys changed.
 */
function formatDiff(
  original: Record<string, unknown>,
  roundTripped: Record<string, unknown>,
  label = 'diff',
): string {
  const diffs: string[] = []

  function walk(a: unknown, b: unknown, path: string): void {
    if (JSON.stringify(a) === JSON.stringify(b)) return
    if (
      typeof a !== 'object' ||
      a === null ||
      typeof b !== 'object' ||
      b === null ||
      Array.isArray(a) ||
      Array.isArray(b)
    ) {
      diffs.push(
        `  ${path}:\n    expected: ${JSON.stringify(a)}\n    actual:   ${JSON.stringify(b)}`,
      )
      return
    }
    const aObj = a as Record<string, unknown>
    const bObj = b as Record<string, unknown>
    const allKeys = new Set([...Object.keys(aObj), ...Object.keys(bObj)])
    for (const k of allKeys) {
      walk(aObj[k], bObj[k], `${path}.${k}`)
    }
  }

  walk(original, roundTripped, '$')
  if (diffs.length === 0) return `${label}: no differences`
  return `${label} (${diffs.length} difference${diffs.length === 1 ? '' : 's'}):\n${diffs.join('\n')}`
}

// ─── Round-trip helper (stubs T17 write) ────────────────────────────────────

/**
 * Write fixture to temp dir, read it back with the real reader.
 * This exercises only the reader (T16) for now.
 * At T17 fill-in: also call writeSettingsJson + read again for full cycle.
 */
async function readFixtureViaFs(fixture: Fixture, testDir: string): Promise<ReadResult> {
  await writeFile(join(testDir, '.claude', 'settings.json'), fixture.raw, 'utf-8')
  return readSettingsJson('project', { cwd: testDir })
}

// ─── Test setup ───────────────────────────────────────────────────────────────

let testDir: string

beforeEach(async () => {
  testDir = join(tmpdir(), `ccm-fix-${Date.now()}-${Math.random().toString(36).slice(2)}`)
  await mkdir(join(testDir, '.claude'), { recursive: true })
})

afterEach(async () => {
  await rm(testDir, { recursive: true, force: true })
})

// ─── Suite: fixture validity ──────────────────────────────────────────────────

describe('Fixture files are valid JSON', () => {
  it('all 10+ fixtures exist and parse without error', async () => {
    const fixtures = await loadFixtures()
    expect(fixtures.length).toBeGreaterThanOrEqual(10)
    for (const f of fixtures) {
      expect(f.parsed, `fixture "${f.name}" should be a non-null object`).toBeTruthy()
      expect(typeof f.parsed).toBe('object')
    }
  })

  it('fixture names match the expected set from task T19', async () => {
    const fixtures = await loadFixtures()
    const names = fixtures.map((f) => f.name).sort()
    const required = [
      'full-known',
      'huge-env',
      'legacy-format',
      'minimal',
      'minimax-provider',
      'multi-scope',
      'nested-hooks',
      'unicode-keys',
      'windows-paths',
      'with-unknowns',
    ].sort()
    for (const req of required) {
      expect(names, `missing fixture "${req}.json"`).toContain(req)
    }
  })
})

// ─── Suite: reader behaviour per fixture ─────────────────────────────────────

describe('Reader parses all fixtures without error', () => {
  it.each([
    'minimal',
    'full-known',
    'with-unknowns',
    'minimax-provider',
    'nested-hooks',
    'multi-scope',
    'unicode-keys',
    'windows-paths',
    'huge-env',
    'legacy-format',
  ])('readSettingsJson: %s', async (name) => {
    const fixtures = await loadFixtures()
    const fixture = fixtures.find((f) => f.name === name)
    expect(fixture, `fixture "${name}" not found`).toBeDefined()
    const result = await readFixtureViaFs(fixture!, testDir)
    expect(result.fileExists).toBe(true)
    expect(typeof result.known).toBe('object')
    expect(typeof result.unknown).toBe('object')
    // Recombine should match original (no data loss in reader).
    // env must be merged separately since both known and unknown can have env sub-objects.
    const knownEnv = result.known['env'] as Record<string, unknown> | undefined
    const unknownEnv = result.unknown['env'] as Record<string, unknown> | undefined
    const mergedEnv = knownEnv || unknownEnv ? { ...unknownEnv, ...knownEnv } : undefined
    const recombined: Record<string, unknown> = {
      ...result.unknown,
      ...result.known,
      ...(mergedEnv ? { env: mergedEnv } : {}),
    }
    const diffs = jsonDiff(fixture!.parsed, recombined)
    expect(diffs, `${name} reader round-trip: ${diffs.join('\n')}`).toHaveLength(0)
  })
})

describe('Reader correctly splits known vs unknown per fixture', () => {
  it('minimal: only known field "model" — unknown is empty', async () => {
    const fixtures = await loadFixtures()
    const f = fixtures.find((fx) => fx.name === 'minimal')!
    const result = await readFixtureViaFs(f, testDir)
    expect(result.known.model).toBe('claude-sonnet-4-5')
    expect(Object.keys(result.unknown)).toHaveLength(0)
  })

  it('with-unknowns: skipDangerousModePermissionPrompt lands in unknown', async () => {
    const fixtures = await loadFixtures()
    const f = fixtures.find((fx) => fx.name === 'with-unknowns')!
    const result = await readFixtureViaFs(f, testDir)
    const unknown = result.unknown as Record<string, unknown>
    expect(unknown['skipDangerousModePermissionPrompt']).toBe(true)
    expect(unknown['ccmInternalDebugFlag']).toBe('verbose')
    // known fields land in known
    expect(result.known.model).toBe('claude-sonnet-4-5')
  })

  it('with-unknowns: unknown env keys split into unknown.env', async () => {
    const fixtures = await loadFixtures()
    const f = fixtures.find((fx) => fx.name === 'with-unknowns')!
    const result = await readFixtureViaFs(f, testDir)
    const unknownEnv = (result.unknown as Record<string, unknown>)['env'] as
      | Record<string, unknown>
      | undefined
    // CUSTOM_INTERNAL_FLAG is not in KNOWN_ENV_KEYS
    expect(unknownEnv?.['CUSTOM_INTERNAL_FLAG']).toBe('enabled')
    // ANTHROPIC_API_KEY IS known — should be in result.known.env
    const knownEnv = result.known['env'] as Record<string, unknown> | undefined
    expect(knownEnv?.['ANTHROPIC_API_KEY']).toBe('sk-ant-api03-placeholder')
  })

  it('full-known: all top-level keys land in known', async () => {
    const fixtures = await loadFixtures()
    const f = fixtures.find((fx) => fx.name === 'full-known')!
    const result = await readFixtureViaFs(f, testDir)
    // Every key from the fixture should be in known (full-known has no unknown fields)
    expect(Object.keys(result.unknown)).toHaveLength(0)
  })

  it('unicode-keys: non-ASCII keys land in unknown', async () => {
    const fixtures = await loadFixtures()
    const f = fixtures.find((fx) => fx.name === 'unicode-keys')!
    const result = await readFixtureViaFs(f, testDir)
    const unknown = result.unknown as Record<string, unknown>
    // All the unicode/emoji keys are unknown
    expect(unknown['설정_언어']).toBe('ko-KR')
    expect(unknown['🚀_launchConfig']).toBeDefined()
    expect(unknown['配置_项目路径']).toBeDefined()
    // Known field survived
    expect(result.known.model).toBe('claude-sonnet-4-5')
  })

  it('huge-env: 25 known env keys + ~45 unknown env keys all preserved', async () => {
    const fixtures = await loadFixtures()
    const f = fixtures.find((fx) => fx.name === 'huge-env')!
    const result = await readFixtureViaFs(f, testDir)
    // Count known + unknown env entries
    const knownEnv = result.known['env'] as Record<string, unknown> | undefined
    const unknownEnv = (result.unknown as Record<string, unknown>)['env'] as
      | Record<string, unknown>
      | undefined
    const knownEnvCount = Object.keys(knownEnv ?? {}).length
    const unknownEnvCount = Object.keys(unknownEnv ?? {}).length
    // Original has 71 env entries total; check none were dropped
    const originalEnvCount = Object.keys((f.parsed['env'] as Record<string, unknown>) ?? {}).length
    expect(knownEnvCount + unknownEnvCount).toBe(originalEnvCount)
  })

  it('nested-hooks: hooks key lands in known (opaque)', async () => {
    const fixtures = await loadFixtures()
    const f = fixtures.find((fx) => fx.name === 'nested-hooks')!
    const result = await readFixtureViaFs(f, testDir)
    // hooks is in KNOWN_FIELD_LIST (z.unknown()) — lands in known
    expect(result.known['hooks']).toBeDefined()
    expect(result.unknown['hooks']).toBeUndefined()
  })

  it('legacy-format: all unknown CC 1.x fields land in unknown', async () => {
    const fixtures = await loadFixtures()
    const f = fixtures.find((fx) => fx.name === 'legacy-format')!
    const result = await readFixtureViaFs(f, testDir)
    const unknown = result.unknown as Record<string, unknown>
    // Legacy fields that aren't in KNOWN_FIELD_LIST
    expect(unknown['smallContextWindow']).toBe(false)
    expect(unknown['preferredEditorMode']).toBe('vim')
    expect(unknown['mcpServers']).toBeDefined()
    // Known fields still land in known
    expect(result.known.model).toBe('claude-3-5-sonnet-20241022')
    expect(result.known.theme).toBe('dark')
  })
})

// ─── Round-trip helper (T17 wired) ───────────────────────────────────────────

/**
 * Full write→read round-trip for a fixture.
 * 1. Write fixture JSON directly to disk
 * 2. Read via reader → get {known, unknown} split
 * 3. Re-write via writer (no updates — just re-merge)
 * 4. Read back the written file
 * Returns both the pre-write and post-write ReadResults.
 */
async function roundTripFixture(
  fixture: Fixture,
  dir: string,
): Promise<{ before: ReadResult; after: ReadResult; serialized: string }> {
  await writeFile(join(dir, '.claude', 'settings.json'), fixture.raw, 'utf-8')
  const before = await readSettingsJson('project', { cwd: dir })
  const result = await writeSettingsJson(
    'project',
    { known: before.known, unknownFields: before.unknown } satisfies SettingsUpdate,
    { cwd: dir, noBackup: true },
  )
  const after = await readSettingsJson('project', { cwd: dir })
  return { before, after, serialized: result.serialized }
}

// ─── Suite: round-trip (T17 wired) ───────────────────────────────────────────

describe.each([
  ['minimal'],
  ['full-known'],
  ['with-unknowns'],
  ['minimax-provider'],
  ['nested-hooks'],
  ['multi-scope'],
  ['unicode-keys'],
  ['windows-paths'],
  ['huge-env'],
  ['legacy-format'],
])('round-trip: %s', (name) => {
  it('write + re-read → no data loss', async () => {
    const fixtures = await loadFixtures()
    const fixture = fixtures.find((f) => f.name === name)!
    const { after } = await roundTripFixture(fixture, testDir)

    // Recombine after round-trip (env merged specially)
    const knownEnv = after.known['env'] as Record<string, unknown> | undefined
    const unknownEnv = after.unknown['env'] as Record<string, unknown> | undefined
    const mergedEnv = knownEnv || unknownEnv ? { ...unknownEnv, ...knownEnv } : undefined
    const recombined: Record<string, unknown> = {
      ...after.unknown,
      ...after.known,
      ...(mergedEnv ? { env: mergedEnv } : {}),
    }
    const diffs = jsonDiff(fixture.parsed, recombined)
    expect(diffs, `${name} round-trip loss:\n${diffs.join('\n')}`).toHaveLength(0)
  })

  it('unknown keys preserved after write→read (ADR-007)', async () => {
    const fixtures = await loadFixtures()
    const fixture = fixtures.find((f) => f.name === name)!
    const { before, after } = await roundTripFixture(fixture, testDir)

    // Every unknown key present before write must still be present after write
    const beforeUnknown = { ...before.unknown } as Record<string, unknown>
    const afterUnknown = { ...after.unknown } as Record<string, unknown>
    for (const [k, v] of Object.entries(beforeUnknown)) {
      if (k === 'env') continue // env is tested separately
      expect(
        JSON.stringify(afterUnknown[k]),
        `${name}: unknown key "${k}" lost or mutated after write`,
      ).toBe(JSON.stringify(v))
    }
  })

  it('forward-compat: synthetic future field survives round-trip', async () => {
    const fixtures = await loadFixtures()
    const fixture = fixtures.find((f) => f.name === name)!
    // Add a synthetic "future" field that the current schema doesn't know about
    const withFuture: Record<string, unknown> = {
      ...fixture.parsed,
      claudeFutureFeature: 'v6-placeholder',
    }
    const futurePath = join(testDir, '.claude', 'settings.json')
    await writeFile(futurePath, JSON.stringify(withFuture, null, 2), 'utf-8')
    const before = await readSettingsJson('project', { cwd: testDir })
    await writeSettingsJson(
      'project',
      { known: before.known, unknownFields: before.unknown } satisfies SettingsUpdate,
      { cwd: testDir, noBackup: true },
    )
    const after = await readSettingsJson('project', { cwd: testDir })
    // The synthetic field must survive in unknown
    const afterUnknown = after.unknown as Record<string, unknown>
    expect(
      afterUnknown['claudeFutureFeature'],
      `${name}: synthetic future field lost after write`,
    ).toBe('v6-placeholder')
  })

  it.todo(`rawText byte-diff: 0 OR only whitespace/key-order differences`)
})

// ─── Suite: diff helper self-test ─────────────────────────────────────────────

describe('formatDiff helper', () => {
  it('returns no-differences for identical objects', () => {
    const result = formatDiff({ a: 1, b: 'x' }, { a: 1, b: 'x' })
    expect(result).toContain('no differences')
  })

  it('identifies changed leaf values', () => {
    const result = formatDiff({ a: 1 }, { a: 2 })
    expect(result).toContain('$.a')
    expect(result).toContain('expected: 1')
    expect(result).toContain('actual:   2')
  })

  it('identifies missing keys', () => {
    const result = formatDiff({ a: 1, b: 2 }, { a: 1 })
    expect(result).toContain('$.b')
  })

  it('identifies extra keys', () => {
    const result = formatDiff({ a: 1 }, { a: 1, b: 'extra' })
    expect(result).toContain('$.b')
  })
})
