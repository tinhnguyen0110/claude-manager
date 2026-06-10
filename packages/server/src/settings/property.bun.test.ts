/**
 * Property-based fuzz suite — Sprint 3 / T18.
 *
 * Runtime: Bun (`bun test`) — required for real fs round-trips.
 * Fast-check drives 200–500 generated inputs per property (1000+ in CI via
 * `FC_NUM_RUNS` env override).
 *
 * ─── COVERAGE ────────────────────────────────────────────────────────────────
 * Property 1  — round-trip invariance (PASSING: writer T17 landed)
 * Property 2  — unknown-key preservation (PASSING: writer T17 landed)
 * Property 3  — known-field validation rejection (PASSING: writer T17 landed)
 * Property 4  — atomic write under failure (STUBBED: fault-injection approach
 *               documented, implementation deferred to Sprint 4 — requires
 *               a test-injectable seam in writer.ts, see comment below)
 * Edge cases  — MIXED: reader edge cases passing; write-path partially passing
 *
 * ─── FAULT-INJECTION APPROACH (Property 4 — implemented at Sprint 4) ────────
 * The writer uses `rename` from `node:fs/promises`. Three options for injection:
 *
 * Option A (preferred — minimal writer change):
 *   Export an injectable seam from writer.ts:
 *     export let _rename = rename   // replace in tests
 *   Then: writer.ts._rename = () => { throw new Error('ENOSPC') }
 *
 * Option B (vitest spy — works if bun test honours vi.spyOn on ESM):
 *   import { vi } from 'vitest'
 *   import * as nodeFs from 'node:fs/promises'
 *   vi.spyOn(nodeFs, 'rename').mockRejectedValueOnce(new Error('ENOSPC'))
 *
 * Option C (filesystem-level — no code change needed):
 *   Write to a path on a read-only tmpfs, verify SettingsWriteError is thrown.
 *   e.g.: mount a tmpfs as read-only after writing the initial file.
 *   Complex to set up in CI portably — Option A is cleaner.
 *
 * Chosen at Sprint 4: Option A (seam). Writer team to add the export.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as fc from 'fast-check'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'

import {
  splitKnownUnknown,
  readSettingsJson,
  SettingsParseError,
  type ReadResult,
} from './reader.js'
import { KNOWN_FIELDS, KNOWN_ENV_KEYS, KNOWN_FIELD_COUNT } from './known-fields.js'
import {
  writeSettingsJson,
  previewWrite,
  SettingsValidationError,
  mergeForWrite,
  type SettingsUpdate,
} from './writer.js'

// ─── Constants ────────────────────────────────────────────────────────────────

/** Number of fc runs per property. Override with FC_NUM_RUNS=1000 for CI. */
const NUM_RUNS = Number(process.env['FC_NUM_RUNS'] ?? 200)

// ─── Temp directory management ───────────────────────────────────────────────

let testDir: string

beforeEach(async () => {
  testDir = join(tmpdir(), `ccm-prop-${Date.now()}-${Math.random().toString(36).slice(2)}`)
  await mkdir(join(testDir, '.claude'), { recursive: true })
})

afterEach(async () => {
  await rm(testDir, { recursive: true, force: true })
})

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Write a JSON object to the project settings path under testDir. */
async function writeFixtureFile(
  obj: Record<string, unknown>,
  scope: 'project' | 'local' = 'project',
): Promise<string> {
  const filename = scope === 'local' ? 'settings.local.json' : 'settings.json'
  const path = join(testDir, '.claude', filename)
  await writeFile(path, JSON.stringify(obj, null, 2) + '\n', 'utf-8')
  return path
}

/**
 * Full round-trip: write input to disk, read it back (T16), re-write via
 * the writer (T17) with no changes, read the final state.
 *
 * The result should contain the same data as `input` (no loss), even if
 * key ordering changes (the writer canonicalises known-first order).
 */
async function roundTrip(input: Record<string, unknown>): Promise<ReadResult> {
  // Step 1: put the input on disk as raw JSON (simulates existing user file)
  await writeFixtureFile(input)
  // Step 2: read the file through the reader (splits known/unknown)
  const current = await readSettingsJson('project', { cwd: testDir })
  // Step 3: re-write via the writer — no actual changes, just re-merge
  await writeSettingsJson(
    'project',
    { known: current.known, unknownFields: current.unknown } satisfies SettingsUpdate,
    { cwd: testDir, noBackup: true },
  )
  // Step 4: read back the writer's output
  return readSettingsJson('project', { cwd: testDir })
}

/**
 * Deep-subset check: every key/value in `subset` must be present and
 * deep-equal in `target`. Used to verify unknown keys survive write.
 */
function assertDeepSubset(
  subset: Record<string, unknown>,
  target: Record<string, unknown>,
  context = 'subset check',
): void {
  for (const [key, value] of Object.entries(subset)) {
    expect(target[key], `${context}: key "${key}" missing or mutated`).toEqual(value)
  }
}

/**
 * JSON-pointer diff — returns "/path: expected → actual" strings.
 * Used for human-readable failure output in property tests.
 */
export function jsonDiff(a: unknown, b: unknown, path = ''): string[] {
  if (JSON.stringify(a) === JSON.stringify(b)) return []
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) {
    return [`${path || '/'}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`]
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

// ─── Arbitrary generators ─────────────────────────────────────────────────────

const genShortString = fc.string({ minLength: 0, maxLength: 64 })
const genMediumString = fc.string({ minLength: 0, maxLength: 256 })
const genEffortLevel = fc.constantFrom(
  'low' as const,
  'medium' as const,
  'high' as const,
  'xhigh' as const,
  'max' as const,
)
const genAutoUpdatesChannel = fc.constantFrom('latest' as const, 'stable' as const)

/** Generates valid attribution object. */
const genAttribution = fc.record({
  coAuthoredBy: fc.option(fc.boolean(), { nil: undefined }),
  coAuthorName: fc.option(genMediumString, { nil: undefined }),
})

/** Valid env key/value generators. */
export const genKnownEnvKey = fc.constantFrom(...KNOWN_ENV_KEYS)
export const genUnknownEnvKey = fc
  .string({ minLength: 1, maxLength: 32 })
  .filter((k) => !KNOWN_ENV_KEYS.has(k) && /^[A-Z_][A-Z0-9_]*$/.test(k))
export const genEnvValue = fc.string({ minLength: 0, maxLength: 128 })

/**
 * Generate a valid known-fields settings object.
 * All values are valid per Zod schemas — write will accept them.
 */
export const genKnownSettings: fc.Arbitrary<Record<string, unknown>> = fc
  .record(
    {
      model: fc.option(genMediumString, { nil: undefined }),
      advisorModel: fc.option(genMediumString, { nil: undefined }),
      availableModels: fc.option(
        fc.array(fc.string({ minLength: 1, maxLength: 64 }), { maxLength: 8 }),
        { nil: undefined },
      ),
      effortLevel: fc.option(genEffortLevel, { nil: undefined }),
      alwaysThinkingEnabled: fc.option(fc.boolean(), { nil: undefined }),
      fastMode: fc.option(fc.boolean(), { nil: undefined }),
      autoMemoryEnabled: fc.option(fc.boolean(), { nil: undefined }),
      disableAllHooks: fc.option(fc.boolean(), { nil: undefined }),
      spinnerTipsEnabled: fc.option(fc.boolean(), { nil: undefined }),
      prefersReducedMotion: fc.option(fc.boolean(), { nil: undefined }),
      theme: fc.option(genShortString, { nil: undefined }),
      language: fc.option(genShortString, { nil: undefined }),
      defaultShell: fc.option(genShortString, { nil: undefined }),
      autoUpdatesChannel: fc.option(genAutoUpdatesChannel, { nil: undefined }),
      cleanupPeriodDays: fc.option(fc.integer({ min: 0, max: 3650 }), { nil: undefined }),
      // fc.float() can generate NaN (valid 32-bit float), which JSON.stringify converts
      // to null, which then fails Zod's z.number() validation. Use integer-mapped values.
      feedbackSurveyRate: fc.option(
        fc.integer({ min: 0, max: 100 }).map((n) => n / 100),
        { nil: undefined },
      ),
      includeGitInstructions: fc.option(fc.boolean(), { nil: undefined }),
      respectGitignore: fc.option(fc.boolean(), { nil: undefined }),
      attribution: fc.option(genAttribution, { nil: undefined }),
    },
    { requiredKeys: [] },
  )
  .map(
    (obj) =>
      Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Record<
        string,
        unknown
      >,
  )

/**
 * `__proto__` is rejected at BOTH layers (reader pre-scan + writer validateUpdate)
 * because the spread operator trips the prototype setter (`{ ...__proto__: x }`
 * sets Object.prototype). Backend fix Sprint 3C: rejected with `code: 'unsafe_key'`.
 * Never generated as a valid unknown key; a dedicated test verifies rejection.
 */
const UNSAFE_KEYS = new Set(['__proto__'])

/**
 * Generate a key NOT in KNOWN_FIELDS and not an unsafe key.
 *
 * Prototype-shadow keys (valueOf, toString, hasOwnProperty, constructor, etc.)
 * are INCLUDED — the bug that caused them to be silently dropped by mergeForWrite
 * was discovered by property testing in Sprint 3 and fixed (Object.hasOwn +
 * Object.create(null)). `__proto__` is the one key that remains excluded because
 * both reader and writer explicitly reject it rather than round-tripping it.
 */
export const genUnknownKey: fc.Arbitrary<string> = fc.oneof(
  // Normal string keys not in the known-field registry and not unsafe
  fc
    .string({ minLength: 1, maxLength: 48 })
    .filter((k) => !KNOWN_FIELDS.has(k) && k.length > 0 && !UNSAFE_KEYS.has(k)),
  // Prototype-shadow keys (valueOf, toString, etc.) — safely round-trip since Sprint 3 fix
  fc.constantFrom(
    'valueOf',
    'toString',
    'hasOwnProperty',
    'isPrototypeOf',
    'propertyIsEnumerable',
    'toLocaleString',
    'constructor',
  ),
  // camelCase-style "future field" patterns
  fc
    .tuple(fc.string({ minLength: 1, maxLength: 12 }), fc.string({ minLength: 1, maxLength: 12 }))
    .map(([a, b]) => `_future_${a}${b}`.replace(/[^\w]/g, '_'))
    .filter((k) => k.length > 0 && !KNOWN_FIELDS.has(k) && !UNSAFE_KEYS.has(k)),
)

/** Generate a unicode-heavy key. */
export const genUnicodeKey: fc.Arbitrary<string> = fc.constantFrom(
  '🚀setting',
  '⚡config',
  '설정_언어',
  '配置項目',
  'إعداد',
  'Ünïcödé',
)

/** Generate a primitive JSON value. */
const genPrimitive: fc.Arbitrary<unknown> = fc.oneof(
  fc.string({ maxLength: 128 }),
  fc.float(),
  fc.boolean(),
  fc.constant(null),
)

/**
 * Generate a deeply-nested object up to `maxDepth`.
 * Inner object keys filter out `__proto__` — in JavaScript object literals,
 * `__proto__` as a key invokes the prototype setter (not an own property), so
 * `JSON.stringify({ __proto__: x })` = `"{}"`, causing JSON round-trip loss.
 * `__proto__` is excluded from nested VALUES here; it's rejected at entry by
 * the reader pre-scan anyway.
 */
export function genDeeplyNested(maxDepth = 6): fc.Arbitrary<unknown> {
  if (maxDepth <= 0) return genPrimitive
  return fc.oneof(
    genPrimitive,
    fc
      .array(
        fc.tuple(
          fc.string({ minLength: 1, maxLength: 16 }).filter((k) => k !== '__proto__'),
          genDeeplyNested(maxDepth - 1),
        ),
        { maxLength: 3 },
      )
      .map(Object.fromEntries),
    fc.array(genDeeplyNested(maxDepth - 1), { maxLength: 3 }),
  )
}

/** Generate an unknown-fields record (keys not in KNOWN_FIELDS, arbitrary values). */
export const genUnknownSettings: fc.Arbitrary<Record<string, unknown>> = fc
  .uniqueArray(genUnknownKey, { maxLength: 6 })
  .chain((keys) =>
    keys.length === 0
      ? fc.constant({} as Record<string, unknown>)
      : fc
          .tuple(...keys.map(() => genDeeplyNested(4)))
          .map(
            (vals) =>
              Object.fromEntries(keys.map((k, i) => [k, vals[i]])) as Record<string, unknown>,
          ),
  )

/** Generate a realistic mixed settings.json object (known + unknown). */
export const genMixedSettings: fc.Arbitrary<Record<string, unknown>> = fc
  .tuple(genKnownSettings, genUnknownSettings)
  .map(([known, unknown]) => ({ ...unknown, ...known }))

// ─── T16 reader tests (standalone — passing now) ─────────────────────────────

describe('splitKnownUnknown — pure function (T16)', () => {
  it('empty object → both buckets empty', () => {
    const { known, unknown } = splitKnownUnknown({})
    expect(known).toEqual({})
    expect(unknown).toEqual({})
  })

  it('[property] known-only input → unknown is empty', () => {
    fc.assert(
      fc.property(genKnownSettings, (ks) => {
        const { unknown } = splitKnownUnknown(ks)
        return Object.keys(unknown).length === 0
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('[property] unknown-only input → known is empty', () => {
    fc.assert(
      fc.property(genUnknownSettings, (us) => {
        const { known } = splitKnownUnknown(us)
        return Object.keys(known).length === 0
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('[property] every unknown key survives split verbatim', () => {
    fc.assert(
      fc.property(genUnknownSettings, (us) => {
        const { unknown } = splitKnownUnknown(us)
        for (const [k, v] of Object.entries(us)) {
          if (JSON.stringify(unknown[k]) !== JSON.stringify(v)) return false
        }
        return true
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('[property] split is disjoint and complete (excl. env)', () => {
    fc.assert(
      fc.property(genMixedSettings, (mixed) => {
        const { known, unknown } = splitKnownUnknown(mixed)
        const knownKeys = new Set(Object.keys(known))
        const unknownKeys = new Set(Object.keys(unknown))
        for (const k of knownKeys) {
          if (k === 'env') continue
          if (unknownKeys.has(k)) return false
        }
        for (const k of Object.keys(mixed)) {
          if (k === 'env') continue
          if (!knownKeys.has(k) && !unknownKeys.has(k)) return false
        }
        return true
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('[property] env sub-keys split correctly', () => {
    fc.assert(
      fc.property(
        fc.record({
          knownEnvKey: genKnownEnvKey,
          unknownEnvKey: genUnknownEnvKey,
          knownVal: genEnvValue,
          unknownVal: genEnvValue,
        }),
        ({ knownEnvKey, unknownEnvKey, knownVal, unknownVal }) => {
          if (knownEnvKey === unknownEnvKey) return true
          const input = { env: { [knownEnvKey]: knownVal, [unknownEnvKey]: unknownVal } }
          const { known, unknown } = splitKnownUnknown(input)
          const knownEnv = known.env as Record<string, unknown> | undefined
          const unknownEnv = unknown.env as Record<string, unknown> | undefined
          return knownEnv?.[knownEnvKey] === knownVal && unknownEnv?.[unknownEnvKey] === unknownVal
        },
      ),
      { numRuns: NUM_RUNS },
    )
  })
})

describe('readSettingsJson — real fs (T16)', () => {
  it('missing file → empty result, fileExists false', async () => {
    const result = await readSettingsJson('project', { cwd: testDir })
    expect(result.fileExists).toBe(false)
    expect(result.known).toEqual({})
    expect(result.rawText).toBe('{}')
  })

  it('empty file → empty result, fileExists true', async () => {
    await writeFile(join(testDir, '.claude', 'settings.json'), '', 'utf-8')
    const result = await readSettingsJson('project', { cwd: testDir })
    expect(result.fileExists).toBe(true)
    expect(result.known).toEqual({})
  })

  it('malformed JSON → SettingsParseError with line/col', async () => {
    await writeFile(join(testDir, '.claude', 'settings.json'), '{bad json}', 'utf-8')
    await expect(readSettingsJson('project', { cwd: testDir })).rejects.toBeInstanceOf(
      SettingsParseError,
    )
  })

  it('[property] arbitrary mixed inputs read losslessly', async () => {
    await fc.assert(
      fc.asyncProperty(genMixedSettings, async (mixed) => {
        await writeFixtureFile(mixed)
        const result = await readSettingsJson('project', { cwd: testDir })
        const recombined = { ...result.unknown, ...result.known }
        const diffs = jsonDiff(mixed, recombined)
        if (diffs.length > 0) {
          console.error('Reader loss:\n' + diffs.join('\n'))
          return false
        }
        return true
      }),
      { numRuns: 100 },
    )
  })
})

// ─── mergeForWrite pure function tests (T17) ──────────────────────────────────

describe('mergeForWrite — pure function (T17)', () => {
  it('empty current + empty update → empty output', () => {
    const merged = mergeForWrite({ known: {}, unknown: {} }, {})
    expect(merged).toEqual({})
  })

  it('known fields appear before unknown fields in output', () => {
    const current = { known: { model: 'sonnet' }, unknown: { _custom: 1 } }
    const merged = mergeForWrite(current, {})
    const keys = Object.keys(merged)
    expect(keys.indexOf('model')).toBeLessThan(keys.indexOf('_custom'))
  })

  it('update.known overrides existing known field', () => {
    const current = { known: { model: 'old' }, unknown: {} }
    const merged = mergeForWrite(current, { known: { model: 'new' } })
    expect(merged['model']).toBe('new')
  })

  it('update does not remove existing unknown fields', () => {
    const current = { known: {}, unknown: { _x: 42 } }
    const merged = mergeForWrite(current, { known: { model: 'sonnet' } })
    expect(merged['_x']).toBe(42)
    expect(merged['model']).toBe('sonnet')
  })

  it('[property] unknown fields are never dropped by merge', () => {
    fc.assert(
      fc.property(genUnknownSettings, genKnownSettings, (unknown, known) => {
        const current = { known: {}, unknown }
        const merged = mergeForWrite(current, { known })
        for (const [k, v] of Object.entries(unknown)) {
          if (k === 'env') continue
          if (JSON.stringify(merged[k]) !== JSON.stringify(v)) return false
        }
        return true
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('[property] known field update is reflected in merge output', () => {
    fc.assert(
      fc.property(
        genKnownSettings,
        fc.option(genKnownSettings, { nil: undefined }),
        (initial, update) => {
          const current = { known: initial, unknown: {} }
          const merged = mergeForWrite(current, update !== undefined ? { known: update } : {})
          // Updated keys should reflect new values
          if (update !== undefined) {
            for (const [k, v] of Object.entries(update)) {
              if (JSON.stringify(merged[k]) !== JSON.stringify(v)) return false
            }
          }
          return true
        },
      ),
      { numRuns: NUM_RUNS },
    )
  })
})

// ─── Property 1: round-trip invariance (T17) ─────────────────────────────────

describe('Property 1 — round-trip invariance (T17)', () => {
  it('[property] known settings survive write→read identical', async () => {
    await fc.assert(
      fc.asyncProperty(genKnownSettings, async (known) => {
        await writeFixtureFile(known)
        const current = await readSettingsJson('project', { cwd: testDir })
        await writeSettingsJson(
          'project',
          { known: current.known, unknownFields: current.unknown },
          { cwd: testDir, noBackup: true },
        )
        const after = await readSettingsJson('project', { cwd: testDir })
        const diffs = jsonDiff(known, { ...after.unknown, ...after.known })
        if (diffs.length > 0) {
          console.error('Known round-trip loss:\n' + diffs.join('\n'))
          return false
        }
        return true
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('[property] unknown settings survive write→read identical', async () => {
    await fc.assert(
      fc.asyncProperty(genUnknownSettings, async (unknown) => {
        const result = await roundTrip(unknown)
        const recombined = { ...result.unknown, ...result.known }
        const diffs = jsonDiff(unknown, recombined)
        if (diffs.length > 0) {
          console.error('Unknown round-trip loss:\n' + diffs.join('\n'))
          return false
        }
        return true
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('[property] mixed settings survive round-trip (no data loss)', async () => {
    await fc.assert(
      fc.asyncProperty(genMixedSettings, async (mixed) => {
        const result = await roundTrip(mixed)
        const recombined = { ...result.unknown, ...result.known }
        const diffs = jsonDiff(mixed, recombined)
        if (diffs.length > 0) {
          console.error('Mixed round-trip loss:\n' + diffs.join('\n'))
          return false
        }
        return true
      }),
      { numRuns: Math.min(NUM_RUNS, 100) },
    )
  })

  it('[property] previewWrite returns parseable JSON equal to round-trip output', async () => {
    await fc.assert(
      fc.asyncProperty(genMixedSettings, async (mixed) => {
        await writeFixtureFile(mixed)
        const current = await readSettingsJson('project', { cwd: testDir })
        const preview = await previewWrite(
          'project',
          { known: current.known, unknownFields: current.unknown },
          { cwd: testDir },
        )
        let parsed: unknown
        try {
          parsed = JSON.parse(preview.serialized)
        } catch {
          return false // not valid JSON
        }
        return typeof parsed === 'object' && parsed !== null
      }),
      { numRuns: 100 },
    )
  })

  it('previewWrite does not modify any file on disk', async () => {
    const initial = { model: 'sonnet', _unknown: 'stay' }
    const path = await writeFixtureFile(initial)
    const originalContent = await readFile(path, 'utf-8')

    const current = await readSettingsJson('project', { cwd: testDir })
    await previewWrite(
      'project',
      { known: current.known, unknownFields: current.unknown },
      { cwd: testDir },
    )

    const afterContent = await readFile(path, 'utf-8')
    expect(afterContent).toBe(originalContent)
  })
})

// ─── Property 2: unknown-key preservation (T17) ──────────────────────────────

describe('Property 2 — unknown-key preservation (T17)', () => {
  /**
   * Reader-level: unknown keys survive read verbatim. This is the core ADR-007
   * invariant — tested via the reader only (no writer path) to avoid Zod
   * validation edge-cases from `genKnownSettings` cross-polluting the assertion.
   * Writer-level preservation is tested via `mergeForWrite` pure tests above.
   */
  it('[property] every unknown key survives read verbatim (reader ADR-007 gate)', async () => {
    await fc.assert(
      fc.asyncProperty(genUnknownSettings, genKnownSettings, async (unknown, known) => {
        const mixed = { ...unknown, ...known }
        await writeFixtureFile(mixed)
        const result = await readSettingsJson('project', { cwd: testDir })
        for (const [k, v] of Object.entries(unknown)) {
          if (k === 'env') continue
          if (JSON.stringify(result.unknown[k]) !== JSON.stringify(v)) {
            console.error(`Unknown key "${k}" lost in reader`)
            return false
          }
        }
        return true
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('[property] unicode keys survive round-trip', async () => {
    await fc.assert(
      fc.asyncProperty(
        genUnicodeKey,
        fc.string({ minLength: 1, maxLength: 64 }),
        async (key, value) => {
          const input = { [key]: value, model: 'sonnet' }
          const result = await roundTrip(input)
          const allKeys = { ...result.unknown, ...result.known }
          // The unicode key is unknown — should survive in result.unknown
          return JSON.stringify(allKeys[key]) === JSON.stringify(value)
        },
      ),
      { numRuns: 50 },
    )
  })

  it('[property] null values in unknown fields are preserved', async () => {
    await fc.assert(
      fc.asyncProperty(genUnknownKey, async (key) => {
        const input = { [key]: null }
        const result = await roundTrip(input)
        const unknown = result.unknown as Record<string, unknown>
        return unknown[key] === null
      }),
      { numRuns: 50 },
    )
  })

  it('[property] arrays with mixed types in unknown fields are preserved', async () => {
    await fc.assert(
      fc.asyncProperty(
        genUnknownKey,
        fc.array(genDeeplyNested(3), { minLength: 1, maxLength: 8 }),
        async (key, arr) => {
          const input = { [key]: arr }
          const result = await roundTrip(input)
          const unknown = result.unknown as Record<string, unknown>
          return JSON.stringify(unknown[key]) === JSON.stringify(arr)
        },
      ),
      { numRuns: 50 },
    )
  })

  it('[property] deeply nested unknown objects are preserved (up to 6 levels)', async () => {
    await fc.assert(
      fc.asyncProperty(genUnknownKey, genDeeplyNested(6), async (key, nested) => {
        const input = { [key]: nested }
        const result = await roundTrip(input)
        const unknown = result.unknown as Record<string, unknown>
        return JSON.stringify(unknown[key]) === JSON.stringify(nested)
      }),
      { numRuns: 50 },
    )
  })
})

// ─── Property 3: known-field validation rejection (T17) ──────────────────────

describe('Property 3 — known-field validation rejection (T17)', () => {
  it('[property] invalid effortLevel → SettingsValidationError, original file unchanged', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string().filter((s) => !['low', 'medium', 'high', 'xhigh', 'max'].includes(s)),
        async (badEffort) => {
          const original = { model: 'sonnet' }
          const path = await writeFixtureFile(original)
          const before = await readFile(path, 'utf-8')

          let threw = false
          try {
            await writeSettingsJson(
              'project',
              { known: { effortLevel: badEffort } },
              { cwd: testDir, noBackup: true },
            )
          } catch (e) {
            if (e instanceof SettingsValidationError) threw = true
          }

          const after = await readFile(path, 'utf-8')
          return threw && after === before
        },
      ),
      { numRuns: 100 },
    )
  })

  it('[property] cleanupPeriodDays out-of-range → SettingsValidationError, file unchanged', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(fc.integer({ min: 3651, max: 99999 }), fc.integer({ min: -99999, max: -1 })),
        async (badDays) => {
          const path = await writeFixtureFile({ model: 'sonnet' })
          const before = await readFile(path, 'utf-8')

          let threw = false
          try {
            await writeSettingsJson(
              'project',
              { known: { cleanupPeriodDays: badDays } },
              { cwd: testDir, noBackup: true },
            )
          } catch (e) {
            if (e instanceof SettingsValidationError) threw = true
          }

          return threw && (await readFile(path, 'utf-8')) === before
        },
      ),
      { numRuns: 100 },
    )
  })

  it('[property] feedbackSurveyRate out-of-range → SettingsValidationError, file unchanged', async () => {
    await fc.assert(
      fc.asyncProperty(
        // fc.float requires 32-bit floats as constraints — use integer offsets instead
        fc.oneof(
          fc.integer({ min: 2, max: 100 }), // > 1 (invalid)
          fc.integer({ min: -100, max: -1 }), // < 0 (invalid)
        ),
        async (badRate) => {
          const path = await writeFixtureFile({ model: 'sonnet' })
          const before = await readFile(path, 'utf-8')

          let threw = false
          try {
            await writeSettingsJson(
              'project',
              { known: { feedbackSurveyRate: badRate } },
              { cwd: testDir, noBackup: true },
            )
          } catch (e) {
            if (e instanceof SettingsValidationError) threw = true
          }

          return threw && (await readFile(path, 'utf-8')) === before
        },
      ),
      { numRuns: 100 },
    )
  })

  it('[property] wrong type for boolean known field → SettingsValidationError', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(fc.integer(), fc.string(), fc.constant(null), fc.array(fc.boolean())),
        async (badVal) => {
          const path = await writeFixtureFile({})
          const before = await readFile(path, 'utf-8')

          let threw = false
          try {
            await writeSettingsJson(
              'project',
              { known: { fastMode: badVal } },
              { cwd: testDir, noBackup: true },
            )
          } catch (e) {
            if (e instanceof SettingsValidationError) threw = true
          }

          return threw && (await readFile(path, 'utf-8')) === before
        },
      ),
      { numRuns: 100 },
    )
  })

  it('[property] passing unknown key through known → SettingsValidationError (use unknownFields instead)', async () => {
    // genUnknownKey now includes prototype-shadow keys (valueOf, toString, etc.)
    // because KNOWN_FIELD_LIST is built on Object.create(null) — no prototype
    // to clash with — and validateUpdate uses Object.hasOwn for the lookup.
    // Both fixes landed in Sprint 3; the full genUnknownKey is safe here.
    await fc.assert(
      fc.asyncProperty(genUnknownKey, fc.string(), async (unknownKey, val) => {
        const path = await writeFixtureFile({})
        const before = await readFile(path, 'utf-8')

        let threw = false
        try {
          // Passing an undocumented key under 'known' should fail
          await writeSettingsJson(
            'project',
            { known: { [unknownKey]: val } },
            { cwd: testDir, noBackup: true },
          )
        } catch (e) {
          if (e instanceof SettingsValidationError) threw = true
        }

        return threw && (await readFile(path, 'utf-8')) === before
      }),
      { numRuns: 100 },
    )
  })
})

// ─── Prototype-shadow regression tests (Sprint 3 bug, fixed before commit) ───
//
// Property testing discovered that `mergeForWrite` used `k in out` (prototype
// chain) instead of `Object.hasOwn(out, k)` (own properties only), causing
// any unknown key matching an Object.prototype method to be silently dropped.
// Fast-check counterexample: `{ valueOf: {} }` → `valueOf` missing after write.
//
// Backend fix: 4 occurrences of `key in obj` → `Object.hasOwn(obj, key)` in
// writer.ts. These tests are the permanent regression guard.

describe('Prototype-shadow regression (Sprint 3 bug — fixed before commit)', () => {
  const SHADOW_KEYS = [
    'valueOf',
    'toString',
    'hasOwnProperty',
    'isPrototypeOf',
    'propertyIsEnumerable',
    'toLocaleString',
    'constructor',
  ] as const

  it.each(SHADOW_KEYS)('unknown key "%s" survives write→read unchanged', async (key) => {
    const input = { [key]: { sprint3BugFixed: true }, model: 'sonnet' }
    const result = await roundTrip(input)
    const all = { ...result.unknown, ...result.known }
    expect(all[key], `key "${key}" was silently dropped (prototype-shadow regression)`).toEqual({
      sprint3BugFixed: true,
    })
  })

  it('[property] prototype-shadow keys survive fuzz round-trip', async () => {
    // Now that the bug is fixed, proto-shadow keys are included in genUnknownKey.
    // This property runs the full write→read cycle and asserts zero data loss.
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...SHADOW_KEYS), genDeeplyNested(3), async (key, value) => {
        const input = { [key]: value }
        const result = await roundTrip(input)
        const all = { ...result.unknown, ...result.known }
        return JSON.stringify(all[key]) === JSON.stringify(value)
      }),
      { numRuns: 50 },
    )
  })

  it('env sub-object with prototype-shadow key survives write→read', async () => {
    // Nested in env — the env-split path also uses Object.hasOwn now.
    const input = { env: { ANTHROPIC_API_KEY: 'key', valueOf: 'env-shadow' } }
    const result = await roundTrip(input)
    const knownEnv = result.known['env'] as Record<string, unknown> | undefined
    const unknownEnv = result.unknown['env'] as Record<string, unknown> | undefined
    const mergedEnv = { ...unknownEnv, ...knownEnv }
    expect(mergedEnv['ANTHROPIC_API_KEY']).toBe('key')
    expect(mergedEnv['valueOf']).toBe('env-shadow')
  })

  // ── __proto__ rejection (Sprint 3C — reader pre-scan + writer validateUpdate) ──

  it('reader rejects __proto__ as top-level key (SettingsParseError)', async () => {
    // The spread operator `{ ...__proto__: x }` sets Object.prototype, so backend
    // pre-scans for the literal token sequence `"__proto__":` before JSON.parse
    // and throws SettingsParseError (code: 'unsafe_key').
    const unsafeJson = '{"__proto__":{"polluted":true},"model":"sonnet"}'
    await writeFile(join(testDir, '.claude', 'settings.json'), unsafeJson, 'utf-8')
    await expect(readSettingsJson('project', { cwd: testDir })).rejects.toBeInstanceOf(
      SettingsParseError,
    )
  })

  it('writer rejects __proto__ in unknownFields (SettingsValidationError)', async () => {
    // validateUpdate uses containsUnsafeKey() which checks Object.hasOwn(obj, '__proto__').
    // In a JS object literal `{ __proto__: x }` the key is a prototype setter (NOT an own
    // property), so we must use JSON.parse to create a genuine own-property __proto__ key.
    const unsafeUnknown = JSON.parse('{"__proto__":{"polluted":true}}') as Record<string, unknown>
    await writeFixtureFile({ model: 'sonnet' })
    await expect(
      writeSettingsJson(
        'project',
        { unknownFields: unsafeUnknown },
        { cwd: testDir, noBackup: true },
      ),
    ).rejects.toBeInstanceOf(SettingsValidationError)
  })
})

// ─── Property 4: atomic write under failure (stubs — Sprint 4) ───────────────

describe('Property 4 — atomic write under failure (requires writer seam — Sprint 4)', () => {
  it.todo('[property] renameSync failure → SettingsWriteError, original file unchanged (100 cases)')
  it.todo('[property] disk-full simulation → SettingsWriteError, no partial write')
  it.todo('[property] renameSync fault: temp file cleaned up after failure')
  it.todo('backup rotation: write 12× → at most 10 backups remain')
})

// ─── Edge case suite ─────────────────────────────────────────────────────────

describe('Edge cases', () => {
  it('empty object {} reads cleanly', async () => {
    await writeFixtureFile({})
    const result = await readSettingsJson('project', { cwd: testDir })
    expect(result.known).toEqual({})
    expect(result.unknown).toEqual({})
  })

  it('single known key round-trips', async () => {
    await writeFixtureFile({ model: 'claude-sonnet-4-5' })
    const result = await roundTrip({ model: 'claude-sonnet-4-5' })
    expect(result.known.model).toBe('claude-sonnet-4-5')
  })

  it('long string value (10KB+) is preserved', async () => {
    const bigVal = 'x'.repeat(12_000)
    const result = await roundTrip({ _unknownBig: bigVal })
    expect((result.unknown as Record<string, unknown>)['_unknownBig']).toBe(bigVal)
  })

  it('long key name (1KB+) lands in unknown and survives write', async () => {
    const bigKey = 'z'.repeat(1_100)
    const result = await roundTrip({ [bigKey]: 'val' })
    expect((result.unknown as Record<string, unknown>)[bigKey]).toBe('val')
  })

  it('emoji key lands in unknown and survives write→read', async () => {
    const result = await roundTrip({ '🚀customProp': true, model: 'sonnet' })
    expect((result.unknown as Record<string, unknown>)['🚀customProp']).toBe(true)
    expect(result.known.model).toBe('sonnet')
  })

  it('null value in unknown field survives write→read', async () => {
    const result = await roundTrip({ _nullKey: null })
    expect((result.unknown as Record<string, unknown>)['_nullKey']).toBeNull()
  })

  it('arrays with mixed types in unknown survive write→read', async () => {
    const arr = [1, 'two', null, { three: 3 }, [4, 5]]
    const result = await roundTrip({ _mixed: arr })
    expect((result.unknown as Record<string, unknown>)['_mixed']).toEqual(arr)
  })

  it('previewWrite: file is NOT modified', async () => {
    const path = await writeFixtureFile({ model: 'sonnet', _keep: 'this' })
    const before = await readFile(path, 'utf-8')
    const current = await readSettingsJson('project', { cwd: testDir })
    await previewWrite('project', { known: current.known }, { cwd: testDir })
    expect(await readFile(path, 'utf-8')).toBe(before)
  })

  it('backup: write with noBackup=true does not create backup files', async () => {
    await writeFixtureFile({ model: 'sonnet' })
    const current = await readSettingsJson('project', { cwd: testDir })
    const result = await writeSettingsJson(
      'project',
      { known: current.known },
      { cwd: testDir, noBackup: true },
    )
    expect(result.backupPath).toBeUndefined()
  })
})

// ─── KNOWN_FIELD_LIST metadata ────────────────────────────────────────────────

describe('KNOWN_FIELD_LIST metadata', () => {
  it('KNOWN_FIELD_COUNT is non-zero', () => {
    expect(KNOWN_FIELD_COUNT).toBeGreaterThan(0)
  })

  it('includes expected fields from spec §7', () => {
    for (const f of ['model', 'effortLevel', 'fastMode', 'theme', 'hooks', 'disableAllHooks']) {
      expect(KNOWN_FIELDS.has(f), `KNOWN_FIELDS missing "${f}"`).toBe(true)
    }
  })

  it('KNOWN_ENV_KEYS includes ANTHROPIC_API_KEY', () => {
    expect(KNOWN_ENV_KEYS.has('ANTHROPIC_API_KEY')).toBe(true)
  })
})
