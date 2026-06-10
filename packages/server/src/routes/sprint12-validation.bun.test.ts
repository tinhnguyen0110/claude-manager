/**
 * Sprint 12 T12-2 — PUT /api/settings per-field type validation tests.
 *
 * 5 integration tests:
 *   1. Round-trip valid value per type (boolean/number/string/enum)
 *   2. Reject malformed: BASH_DEFAULT_TIMEOUT_MS=999 (below min) → 422
 *   3. Reject malformed: enum mismatch CCM_LOGGING_LEVEL=foo → 422
 *   4. Unknown field preservation: FOO_BAR=baz mixed with known fields
 *   5. Range edge cases: min and max accepted; min-1 and max+1 rejected
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, type SseBroadcaster } from '../app.js'
import { createDb } from '../db/index.js'
import { createLogger } from '../logging.js'
import { clearRateLimitStore } from '../middleware/rate-limit.js'
import { validateEnvFields } from '../settings/env-validator.js'

const AUTH = { Authorization: 'Bearer test-token' }

let tmp: string
let dbHandle: ReturnType<typeof createDb>
let app: ReturnType<typeof createApp>

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-s12-'))
  mkdirSync(join(tmp, '.claude'), { recursive: true })

  dbHandle = createDb(':memory:')
  const { logger } = createLogger({ inMemory: true, level: 'silent' })
  const broadcaster: SseBroadcaster = { publish: () => undefined }
  app = createApp({ db: dbHandle.db, logger, broadcaster, settingsCwd: tmp, settingsHome: tmp })
})

afterEach(() => {
  dbHandle.close()
  rmSync(tmp, { recursive: true, force: true })
})

function seedSettings(content: Record<string, unknown> = {}) {
  writeFileSync(join(tmp, '.claude', 'settings.json'), JSON.stringify(content, null, 2))
}

async function put(scope: string, body: Record<string, unknown>) {
  return app.request(`/api/settings?scope=${scope}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...AUTH },
    body: JSON.stringify(body),
  })
}

async function get(scope: string) {
  return app.request(`/api/settings?scope=${scope}`, { headers: AUTH })
}

// ─── Test 1: Round-trip valid value per type ──────────────────────────────────

describe('Sprint 12 T12-2 — valid values per type', () => {
  it('boolean, number, string, enum all accepted and round-tripped', async () => {
    seedSettings({})

    const res = await put('user', {
      known: {
        env: {
          // Boolean field (string 'true')
          CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: 'true',
          // Number range field
          CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '50',
          // Enum field
          CCM_LOGGING_LEVEL: 'info',
          // Free-string field
          BASH_DEFAULT_CWD: '/home/user/projects',
        },
      },
    })
    expect(res.status).toBe(200)

    const getRes = await get('user')
    const body = (await getRes.json()) as { data: { known: Record<string, unknown> } }
    const env = body.data.known['env'] as Record<string, unknown>

    expect(env?.['CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS']).toBe('true')
    expect(env?.['CLAUDE_AUTOCOMPACT_PCT_OVERRIDE']).toBe('50')
    expect(env?.['CCM_LOGGING_LEVEL']).toBe('info')
    expect(env?.['BASH_DEFAULT_CWD']).toBe('/home/user/projects')
  })
})

// ─── Test 2: Reject malformed number (below min) ─────────────────────────────

describe('Sprint 12 T12-2 — reject malformed number below min', () => {
  it('BASH_DEFAULT_TIMEOUT_MS=999 (below 1000 min) → 422 with field error', async () => {
    seedSettings({})

    const res = await put('user', {
      known: { env: { BASH_DEFAULT_TIMEOUT_MS: '999' } },
    })
    expect(res.status).toBe(422)

    const body = (await res.json()) as { success: false; error: { message: string } }
    // Error message must name the field
    expect(body.error.message).toContain('BASH_DEFAULT_TIMEOUT_MS')
    // Error message must describe the range
    expect(body.error.message).toMatch(/out of range|range|1000/)
  })
})

// ─── Test 3: Reject malformed enum value ─────────────────────────────────────

describe('Sprint 12 T12-2 — reject malformed enum', () => {
  it('CCM_LOGGING_LEVEL=foo → 422 with enum error listing valid values', async () => {
    seedSettings({})

    const res = await put('user', {
      known: { env: { CCM_LOGGING_LEVEL: 'foo' } },
    })
    expect(res.status).toBe(422)

    const body = (await res.json()) as { success: false; error: { message: string } }
    expect(body.error.message).toContain('CCM_LOGGING_LEVEL')
    // Must list valid enum values
    expect(body.error.message).toMatch(/silent|error|warn|info|debug|trace/)
  })
})

// ─── Test 4: Unknown field preservation through PUT ──────────────────────────

describe('Sprint 12 T12-2 — unknown env var preserved', () => {
  it('FOO_BAR=baz mixed with known fields — unknown key preserved byte-for-byte', async () => {
    // Seed with known + unknown env vars
    seedSettings({
      env: {
        CCM_LOGGING_LEVEL: 'debug',
        FOO_BAR: 'baz',
        MY_CUSTOM_VAR: 'custom-value-123',
      },
    })

    // Update known env field
    const res = await put('user', {
      known: { env: { CCM_LOGGING_LEVEL: 'info' } },
    })
    expect(res.status).toBe(200)

    // Read settings.json directly — unknown env vars must survive
    const settingsPath = join(tmp, '.claude', 'settings.json')
    const diskContent = JSON.parse(readFileSync(settingsPath, 'utf-8'))
    expect(diskContent.env?.CCM_LOGGING_LEVEL).toBe('info') // updated
    expect(diskContent.env?.FOO_BAR).toBe('baz') // preserved (unknown)
    expect(diskContent.env?.MY_CUSTOM_VAR).toBe('custom-value-123') // preserved (unknown)
  })
})

// ─── Test 5: Range edge cases (min/max accepted; min-1/max+1 rejected) ────────

describe('Sprint 12 T12-2 — range edge cases', () => {
  it('CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: min(1) and max(100) accepted; 0 and 101 rejected', async () => {
    seedSettings({})

    // min value accepted
    const minRes = await put('user', { known: { env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '1' } } })
    expect(minRes.status).toBe(200)

    // max value accepted
    const maxRes = await put('user', { known: { env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '100' } } })
    expect(maxRes.status).toBe(200)

    // min-1 rejected
    const belowMin = await put('user', { known: { env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '0' } } })
    expect(belowMin.status).toBe(422)
    const belowBody = (await belowMin.json()) as { error: { message: string } }
    expect(belowBody.error.message).toContain('CLAUDE_AUTOCOMPACT_PCT_OVERRIDE')

    // max+1 rejected
    const aboveMax = await put('user', {
      known: { env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '101' } },
    })
    expect(aboveMax.status).toBe(422)
    const aboveBody = (await aboveMax.json()) as { error: { message: string } }
    expect(aboveBody.error.message).toContain('CLAUDE_AUTOCOMPACT_PCT_OVERRIDE')
  })

  it('BASH_MAX_TIMEOUT_MS: min(1000) and max(3600000) accepted; 999 and 3600001 rejected', async () => {
    seedSettings({})

    const minRes = await put('user', { known: { env: { BASH_MAX_TIMEOUT_MS: '1000' } } })
    expect(minRes.status).toBe(200)

    const maxRes = await put('user', { known: { env: { BASH_MAX_TIMEOUT_MS: '3600000' } } })
    expect(maxRes.status).toBe(200)

    const belowMin = await put('user', { known: { env: { BASH_MAX_TIMEOUT_MS: '999' } } })
    expect(belowMin.status).toBe(422)

    const aboveMax = await put('user', { known: { env: { BASH_MAX_TIMEOUT_MS: '3600001' } } })
    expect(aboveMax.status).toBe(422)
  })
})

// ─── Unit: validateEnvFields ─────────────────────────────────────────────────

describe('validateEnvFields unit tests', () => {
  it('returns no errors for valid inputs', () => {
    expect(
      validateEnvFields({
        CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: 'false',
        CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '50',
        CCM_LOGGING_LEVEL: 'warn',
        BASH_DEFAULT_CWD: '/tmp',
      }),
    ).toHaveLength(0)
  })

  it('returns error for invalid boolean value', () => {
    const errors = validateEnvFields({ CLAUDE_CODE_FORK_SUBAGENT: 'yes' })
    expect(errors).toHaveLength(1)
    expect(errors[0]!.field).toBe('env.CLAUDE_CODE_FORK_SUBAGENT')
  })

  it('returns error for number out of range', () => {
    const errors = validateEnvFields({ BASH_MAX_OUTPUT_LENGTH: '50' }) // below 100
    expect(errors).toHaveLength(1)
    expect(errors[0]!.message).toContain('BASH_MAX_OUTPUT_LENGTH')
  })

  it('passes through unknown keys (ADR-007 — never reject unknown fields)', () => {
    // Unknown key with arbitrary value — must NOT produce errors
    const errors = validateEnvFields({ MY_UNKNOWN_KEY: 'anything-goes' })
    expect(errors).toHaveLength(0)
  })

  it('accepts JS boolean true/false for boolean fields (lenient input — real booleans, not strings)', () => {
    // Real JS booleans (not strings) must also be accepted
    // String(true) = 'true', String(false) = 'false' — both in BOOL_VALUES set
    const errorsTrue = validateEnvFields({ CCM_AUTO_INSTALL_HOOKS: true as unknown as string })
    expect(errorsTrue).toHaveLength(0)

    const errorsFalse = validateEnvFields({ CCM_AUTO_INSTALL_HOOKS: false as unknown as string })
    expect(errorsFalse).toHaveLength(0)
  })
})

// ─── Fix 1: Empty PUT body → 422 ────────────────────────────────────────────

describe('Sprint 12 T12-2 fix — empty PUT body rejected', () => {
  it('PUT /api/settings with empty {} body → 422 with clear message', async () => {
    seedSettings({})

    const res = await put('user', {})
    expect(res.status).toBe(422)

    const body = (await res.json()) as { success: false; error: { message: string } }
    expect(body.error.message).toContain('Empty body')
  })

  it('PUT /api/settings with only empty known → 422', async () => {
    seedSettings({})
    const res = await put('user', { known: {} })
    expect(res.status).toBe(422)
  })
})
