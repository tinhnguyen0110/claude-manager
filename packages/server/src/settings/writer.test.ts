// Settings writer tests — Sprint 3 / T17.
//
// Each test uses an isolated temp dir for both the project home and the
// backup folder, so the user's real ~/.claude is never touched.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
  existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  previewWrite,
  SettingsValidationError,
  SettingsWriteError,
  writeSettingsJson,
  mergeForWrite,
} from './writer.js'

let tmp: string
let cwd: string
let home: string
let backupDir: string

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'ccm-writer-'))
  cwd = join(tmp, 'project')
  home = join(tmp, 'home')
  backupDir = join(tmp, 'backups')
  mkdirSync(cwd, { recursive: true })
  mkdirSync(home, { recursive: true })
})

afterEach(() => {
  // Restore writability before cleanup, or rmSync will refuse on read-only dirs.
  try {
    chmodSync(join(cwd, '.claude'), 0o755)
  } catch {
    /* dir may not exist */
  }
  rmSync(tmp, { recursive: true, force: true })
})

function projPath() {
  return join(cwd, '.claude', 'settings.json')
}
function seedProject(content: string) {
  mkdirSync(join(cwd, '.claude'), { recursive: true })
  writeFileSync(projPath(), content, 'utf-8')
}
function readProject() {
  return readFileSync(projPath(), 'utf-8')
}

const opts = () => ({ cwd, home, backupDir })

// ───────────────────────────────────────────────────────────────────────────

describe('mergeForWrite (pure)', () => {
  it('preserves unknown top-level keys when only known are updated', () => {
    const merged = mergeForWrite(
      {
        known: { theme: 'dark' },
        unknown: { mysteryKey: { nested: ['v'] } },
      },
      { known: { theme: 'light' } },
    )
    expect(merged.theme).toBe('light')
    expect(merged.mysteryKey).toEqual({ nested: ['v'] })
  })

  it('preserves unknown env subkeys when only known env updates are sent', () => {
    const merged = mergeForWrite(
      {
        known: { env: { ANTHROPIC_API_KEY: 'old-sk' } },
        unknown: { env: { CUSTOM_THING: 'survive' } },
      },
      { known: { env: { ANTHROPIC_API_KEY: 'new-sk' } } },
    )
    expect(merged.env).toEqual({
      ANTHROPIC_API_KEY: 'new-sk',
      CUSTOM_THING: 'survive',
    })
  })

  it('orders known fields first then unknown fields', () => {
    const merged = mergeForWrite(
      {
        known: { theme: 'dark', model: 'sonnet' },
        unknown: { skipDangerousModePermissionPrompt: true, customA: 1 },
      },
      {},
    )
    const keys = Object.keys(merged)
    // model comes before theme in KNOWN_FIELD_LIST insertion order; both come
    // before unknown keys.
    expect(keys.indexOf('model')).toBeLessThan(keys.indexOf('theme'))
    expect(keys.indexOf('theme')).toBeLessThan(keys.indexOf('skipDangerousModePermissionPrompt'))
    expect(keys.indexOf('theme')).toBeLessThan(keys.indexOf('customA'))
  })

  it('orders env subkeys with known env first then unknown env', () => {
    const merged = mergeForWrite(
      {
        known: { env: { ANTHROPIC_API_KEY: 'sk' } },
        unknown: { env: { Z_CUSTOM: 'z', A_CUSTOM: 'a' } },
      },
      {},
    )
    const envKeys = Object.keys(merged.env as Record<string, unknown>)
    expect(envKeys[0]).toBe('ANTHROPIC_API_KEY')
    expect(envKeys.slice(1).sort()).toEqual(['A_CUSTOM', 'Z_CUSTOM'])
  })

  it('passes through unknownFields update verbatim', () => {
    const merged = mergeForWrite(
      { known: {}, unknown: {} },
      { unknownFields: { newWeirdKey: { x: 1 } } },
    )
    expect(merged.newWeirdKey).toEqual({ x: 1 })
  })

  // Regression — fast-check found this in T18: any unknown key whose name
  // shadows an `Object.prototype` member (`valueOf`, `toString`, etc.) was
  // silently dropped because `key in plainObject` walks the prototype chain.
  // Fix: use `Object.hasOwn` for every membership check on plain objects.
  it('preserves unknown keys that shadow Object.prototype members', () => {
    const protoKeys = [
      'valueOf',
      'toString',
      'hasOwnProperty',
      'constructor',
      'isPrototypeOf',
      'propertyIsEnumerable',
      'toLocaleString',
    ]
    const seed: Record<string, unknown> = {}
    for (const k of protoKeys) seed[k] = { sentinel: k }

    const merged = mergeForWrite({ known: { theme: 'dark' }, unknown: seed }, {})
    for (const k of protoKeys) {
      expect(merged[k]).toEqual({ sentinel: k })
    }
  })

  it('preserves an env subkey whose name shadows Object.prototype', () => {
    const merged = mergeForWrite(
      {
        known: { env: { ANTHROPIC_API_KEY: 'sk' } },
        unknown: { env: { valueOf: 'survive', toString: 'me' } },
      },
      { known: { env: { ANTHROPIC_API_KEY: 'sk-2' } } },
    )
    const env = merged.env as Record<string, unknown>
    expect(env.ANTHROPIC_API_KEY).toBe('sk-2')
    expect(env.valueOf).toBe('survive')
    expect(env.toString).toBe('me')
  })
})

// ───────────────────────────────────────────────────────────────────────────

describe('writeSettingsJson — round-trip', () => {
  it('write → read → write produces the same serialized text', async () => {
    seedProject(JSON.stringify({ theme: 'dark', model: 'sonnet' }, null, 2))
    const r1 = await writeSettingsJson('project', { known: { effortLevel: 'high' } }, opts())
    const r2 = await writeSettingsJson('project', {}, opts())
    expect(r2.serialized).toBe(r1.serialized)
  })

  it('preserves an unknown env subkey across a known env update', async () => {
    seedProject(
      JSON.stringify({ env: { ANTHROPIC_API_KEY: 'old', CUSTOM_INTERNAL: 'survive' } }, null, 2),
    )
    await writeSettingsJson('project', { known: { env: { ANTHROPIC_API_KEY: 'new' } } }, opts())
    const after = JSON.parse(readProject())
    expect(after.env.ANTHROPIC_API_KEY).toBe('new')
    expect(after.env.CUSTOM_INTERNAL).toBe('survive')
  })

  it('preserves an undocumented top-level key across an empty update', async () => {
    seedProject(JSON.stringify({ skipAutoPermissionPrompt: true, theme: 'dark' }))
    await writeSettingsJson('project', {}, opts())
    const after = JSON.parse(readProject())
    expect(after.skipAutoPermissionPrompt).toBe(true)
    expect(after.theme).toBe('dark')
  })

  // Regression for the prototype-shadowing bug — full file pipeline (not just
  // the pure merge). Settings.json has unknown keys named `valueOf` /
  // `hasOwnProperty`; we write a benign known update and verify the disk
  // state still contains them.
  it('round-trips unknown keys whose names shadow Object.prototype', async () => {
    seedProject(
      JSON.stringify({
        theme: 'dark',
        valueOf: { sentinel: 'a' },
        hasOwnProperty: { sentinel: 'b' },
        toString: 'c',
      }),
    )
    await writeSettingsJson('project', { known: { theme: 'light' } }, opts())
    const after = JSON.parse(readProject())
    expect(after.theme).toBe('light')
    expect(after.valueOf).toEqual({ sentinel: 'a' })
    expect(after.hasOwnProperty).toEqual({ sentinel: 'b' })
    expect(after.toString).toBe('c')
  })

  it('writes 2-space indent + trailing newline', async () => {
    seedProject('{}')
    const result = await writeSettingsJson('project', { known: { theme: 'dark' } }, opts())
    expect(result.serialized.endsWith('\n')).toBe(true)
    // First non-empty indented line should start with two spaces.
    const lines = result.serialized.split('\n')
    expect(lines.some((l) => l.startsWith('  "'))).toBe(true)
  })

  it('creates the .claude directory when missing', async () => {
    // Don't seed — file and dir don't exist.
    await writeSettingsJson('project', { known: { theme: 'dark' } }, opts())
    expect(existsSync(projPath())).toBe(true)
  })
})

// ───────────────────────────────────────────────────────────────────────────

describe('writeSettingsJson — validation', () => {
  it('rejects a known field with the wrong type, no file write', async () => {
    seedProject('{"theme":"dark"}')
    const before = readProject()
    await expect(
      // theme expects a string
      writeSettingsJson('project', { known: { theme: 42 as unknown as string } }, opts()),
    ).rejects.toBeInstanceOf(SettingsValidationError)
    expect(readProject()).toBe(before)
  })

  it('rejects an undocumented field passed under known, suggests unknownFields', async () => {
    seedProject('{}')
    try {
      await writeSettingsJson(
        'project',
        { known: { weirdMadeUpKey: 1 } as unknown as Record<string, unknown> },
        opts(),
      )
      expect.fail('should have thrown')
    } catch (err) {
      expect(err).toBeInstanceOf(SettingsValidationError)
      const e = err as SettingsValidationError
      expect(e.fieldErrors[0]?.path).toEqual(['known', 'weirdMadeUpKey'])
      expect(e.fieldErrors[0]?.message).toMatch(/unknownFields/)
    }
  })

  it('accepts an undocumented field under unknownFields', async () => {
    seedProject('{}')
    await writeSettingsJson('project', { unknownFields: { weirdMadeUpKey: 1 } }, opts())
    const after = JSON.parse(readProject())
    expect(after.weirdMadeUpKey).toBe(1)
  })

  // Regression — fast-check found a SECOND prototype-shadow gap, this time
  // on the lookup side: `KNOWN_FIELD_LIST[userField]` returned the inherited
  // `Object.prototype.valueOf` function (truthy) when userField was 'valueOf',
  // so validation was silently skipped — and then the code crashed trying to
  // call `.safeParse()` on the function. Both layers fixed:
  //   1. KNOWN_FIELD_LIST is now built on `Object.create(null)` (structural).
  //   2. validateUpdate guards every lookup with `Object.hasOwn` (targeted).
  it.each([
    'valueOf',
    'toString',
    'hasOwnProperty',
    'constructor',
    'isPrototypeOf',
    'propertyIsEnumerable',
    'toLocaleString',
  ])(
    'rejects prototype-shadow key %j under known with code=unknown_field (no crash)',
    async (protoKey) => {
      seedProject('{}')
      try {
        await writeSettingsJson(
          'project',
          { known: { [protoKey]: 'whatever' } as unknown as Record<string, unknown> },
          opts(),
        )
        expect.fail('should have thrown SettingsValidationError')
      } catch (err) {
        expect(err).toBeInstanceOf(SettingsValidationError)
        const e = err as SettingsValidationError
        expect(e.fieldErrors[0]?.path).toEqual(['known', protoKey])
        expect(e.fieldErrors[0]?.code).toBe('unknown_field')
        expect(e.fieldErrors[0]?.message).toMatch(/unknownFields/)
      }
      // File untouched — pre-write content preserved.
      expect(readProject()).toBe('{}')
    },
  )

  // `__proto__` is special: rejected with code=`unsafe_key` rather than
  // `unknown_field`, at BOTH `known` and `unknownFields`. Security exception
  // to ADR-007; T18 fast-check found data-loss when `__proto__` was treated
  // as a normal unknown key (spread invokes the prototype setter and drops
  // the data silently).
  // NB: object-literal `{__proto__: X}` invokes the prototype setter — it
  // does NOT create an own property. To simulate real wire input where a
  // client sent `"__proto__"` as a JSON key, we use `JSON.parse` here, which
  // (per ES2020+) uses `[[DefineOwnProperty]]` and creates a true own
  // property — exactly the case our boundary-check needs to defend against.
  it('rejects __proto__ under known with code=unsafe_key', async () => {
    seedProject('{}')
    const known = JSON.parse('{"__proto__": "evil"}') as Record<string, unknown>
    try {
      await writeSettingsJson('project', { known }, opts())
      expect.fail('should have thrown SettingsValidationError')
    } catch (err) {
      expect(err).toBeInstanceOf(SettingsValidationError)
      const e = err as SettingsValidationError
      expect(e.fieldErrors[0]?.path).toEqual(['known', '__proto__'])
      expect(e.fieldErrors[0]?.code).toBe('unsafe_key')
      expect(e.fieldErrors[0]?.message).toMatch(/prototype pollution/i)
    }
    expect(readProject()).toBe('{}')
  })

  it('rejects __proto__ under unknownFields (top-level) with code=unsafe_key', async () => {
    seedProject('{}')
    const unknownFields = JSON.parse('{"__proto__": {"polluted": true}}') as Record<string, unknown>
    try {
      await writeSettingsJson('project', { unknownFields }, opts())
      expect.fail('should have thrown SettingsValidationError')
    } catch (err) {
      expect(err).toBeInstanceOf(SettingsValidationError)
      const e = err as SettingsValidationError
      expect(e.fieldErrors[0]?.path).toEqual(['unknownFields'])
      expect(e.fieldErrors[0]?.code).toBe('unsafe_key')
    }
    expect(readProject()).toBe('{}')
  })

  it('rejects __proto__ nested inside unknownFields with code=unsafe_key', async () => {
    seedProject('{}')
    const unknownFields = JSON.parse('{"wrapper": {"inner": {"__proto__": 1}}}') as Record<
      string,
      unknown
    >
    try {
      await writeSettingsJson('project', { unknownFields }, opts())
      expect.fail('should have thrown SettingsValidationError')
    } catch (err) {
      expect(err).toBeInstanceOf(SettingsValidationError)
      const e = err as SettingsValidationError
      expect(e.fieldErrors[0]?.code).toBe('unsafe_key')
    }
    expect(readProject()).toBe('{}')
  })

  it('rejects __proto__ inside an array under unknownFields', async () => {
    seedProject('{}')
    const unknownFields = JSON.parse('{"someList": [1, {"__proto__": null}, 3]}') as Record<
      string,
      unknown
    >
    try {
      await writeSettingsJson('project', { unknownFields }, opts())
      expect.fail('should have thrown SettingsValidationError')
    } catch (err) {
      expect(err).toBeInstanceOf(SettingsValidationError)
      const e = err as SettingsValidationError
      expect(e.fieldErrors[0]?.code).toBe('unsafe_key')
    }
    expect(readProject()).toBe('{}')
  })

  it('reports multiple field errors in a single throw', async () => {
    seedProject('{}')
    try {
      await writeSettingsJson(
        'project',
        {
          known: {
            theme: 42 as unknown as string, // wrong type
            cleanupPeriodDays: -5, // out of range
          },
        },
        opts(),
      )
      expect.fail('should have thrown')
    } catch (err) {
      const e = err as SettingsValidationError
      const paths = e.fieldErrors.map((fe) => fe.path.join('.'))
      expect(paths).toContain('known.theme')
      expect(paths).toContain('known.cleanupPeriodDays')
    }
  })
})

// ───────────────────────────────────────────────────────────────────────────

describe('writeSettingsJson — atomicity', () => {
  // Atomicity strategy: writer creates a tmp file then renames over the
  // target. We simulate "kill -9 mid-write" by dropping write permission on
  // the target directory — the writer's `writeFile` for the tmp file fails
  // with EACCES, causing it to throw SettingsWriteError before any rename
  // touches the original. Skipped on platforms where chmod is advisory or
  // when the test runs as root (where 0o500 doesn't deny writes).

  const isRoot = (() => {
    const geteuid = (process as unknown as { geteuid?: () => number }).geteuid
    return typeof geteuid === 'function' && geteuid() === 0
  })()

  const skipIfRoot = isRoot ? it.skip : it

  skipIfRoot(
    'IO failure leaves the original file untouched + throws SettingsWriteError',
    async () => {
      seedProject('{"theme":"dark"}')
      const before = readProject()
      // Make the .claude dir read-only so the tmp-file write fails.
      chmodSync(join(cwd, '.claude'), 0o500)
      await expect(
        writeSettingsJson('project', { known: { theme: 'light' } }, opts()),
      ).rejects.toBeInstanceOf(SettingsWriteError)
      // Restore so we can read the file.
      chmodSync(join(cwd, '.claude'), 0o755)
      expect(readProject()).toBe(before)
    },
  )

  it('cleans up the tmp file on successful write (no orphan .tmp.* file)', async () => {
    seedProject('{"theme":"dark"}')
    await writeSettingsJson('project', { known: { theme: 'light' } }, opts())
    const dirEntries = readdirSync(join(cwd, '.claude'))
    const tmpFiles = dirEntries.filter((n) => n.includes('.tmp.'))
    expect(tmpFiles).toEqual([])
  })

  it('rename atomically replaces the file (file always present)', async () => {
    seedProject('{"theme":"dark"}')
    // Sanity check: invariant — at no point during write does the target
    // file disappear. We approximate by checking before + after only; the
    // actual atomicity comes from POSIX rename semantics and is documented.
    expect(existsSync(projPath())).toBe(true)
    await writeSettingsJson('project', { known: { theme: 'light' } }, opts())
    expect(existsSync(projPath())).toBe(true)
    expect(JSON.parse(readProject()).theme).toBe('light')
  })
})

// ───────────────────────────────────────────────────────────────────────────

describe('writeSettingsJson — backup rotation', () => {
  it('creates a backup per write, retaining the newest N', async () => {
    seedProject('{"theme":"dark"}')
    for (let i = 0; i < 12; i++) {
      await writeSettingsJson(
        'project',
        { known: { theme: i % 2 === 0 ? 'dark' : 'light' } },
        { ...opts(), backupRetention: 10 },
      )
    }
    const backups = readdirSync(backupDir).filter((n) => n.startsWith('project-'))
    expect(backups.length).toBeLessThanOrEqual(10)
    expect(backups.length).toBeGreaterThan(0)
  })

  it('does not back up when the file did not exist beforehand', async () => {
    // Project settings absent — first write creates fresh, nothing to back up.
    await writeSettingsJson('project', { known: { theme: 'dark' } }, opts())
    const backupExists = existsSync(backupDir)
      ? readdirSync(backupDir).filter((n) => n.startsWith('project-')).length > 0
      : false
    expect(backupExists).toBe(false)
  })

  it('respects noBackup option', async () => {
    seedProject('{"theme":"dark"}')
    await writeSettingsJson('project', { known: { theme: 'light' } }, { ...opts(), noBackup: true })
    const backupExists = existsSync(backupDir)
      ? readdirSync(backupDir).filter((n) => n.startsWith('project-')).length > 0
      : false
    expect(backupExists).toBe(false)
  })

  it('respects CCM_NO_SETTINGS_BACKUP=1 env var', async () => {
    seedProject('{"theme":"dark"}')
    const prev = process.env['CCM_NO_SETTINGS_BACKUP']
    process.env['CCM_NO_SETTINGS_BACKUP'] = '1'
    try {
      await writeSettingsJson('project', { known: { theme: 'light' } }, opts())
    } finally {
      if (prev === undefined) {
        delete process.env['CCM_NO_SETTINGS_BACKUP']
      } else {
        process.env['CCM_NO_SETTINGS_BACKUP'] = prev
      }
    }
    const backupExists = existsSync(backupDir)
      ? readdirSync(backupDir).filter((n) => n.startsWith('project-')).length > 0
      : false
    expect(backupExists).toBe(false)
  })
})

// ───────────────────────────────────────────────────────────────────────────

describe('writeSettingsJson — file mode preservation', () => {
  it('preserves the original mode bits across a write', async () => {
    seedProject('{"theme":"dark"}')
    chmodSync(projPath(), 0o640)
    const before = statSync(projPath()).mode & 0o7777
    expect(before).toBe(0o640)
    await writeSettingsJson('project', { known: { theme: 'light' } }, opts())
    const after = statSync(projPath()).mode & 0o7777
    expect(after).toBe(0o640)
  })

  it('uses 0o600 for a freshly-created file', async () => {
    // No seed → file does not exist → writer creates with default mode 0o600.
    await writeSettingsJson('project', { known: { theme: 'dark' } }, opts())
    const mode = statSync(projPath()).mode & 0o7777
    // umask may strip group/other bits but never adds them; 0o600 is upper bound.
    expect(mode & 0o077).toBe(0)
  })
})

// ───────────────────────────────────────────────────────────────────────────

describe('previewWrite', () => {
  it('returns the would-be JSON without writing', async () => {
    seedProject('{"theme":"dark"}')
    const before = readProject()
    const preview = await previewWrite('project', { known: { theme: 'light' } }, opts())
    expect(preview.serialized).toContain('"theme": "light"')
    expect(readProject()).toBe(before)
  })

  it('still validates and throws on bad updates', async () => {
    seedProject('{}')
    await expect(
      previewWrite('project', { known: { theme: 42 as unknown as string } }, opts()),
    ).rejects.toBeInstanceOf(SettingsValidationError)
  })
})
