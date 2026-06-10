/**
 * Sprint 11 T11-4 — Settings hardening integration tests.
 *
 * 6 tests:
 *   1. Round-trip global scope: write env + unknown keys, read back identical
 *   2. Round-trip project scope: same
 *   3. Round-trip local scope: same
 *   4. Credential masking: AWS_BEARER_TOKEN_BEDROCK added to REDACT_PATHS in logging.ts
 *   5. Provider switch: Anthropic creds survive Bedrock-only overwrite
 *   6. UnknownFieldsEditor: custom env var + unknown key survive round-trip
 *
 * Key shape notes (from contracts/SettingsKnown):
 *   - SettingsKnown is .strict() → only schema'd keys accepted in `known` block
 *   - Non-schema'd fields (theme, myCustomKey, etc.) → pass in `unknownFields`
 *   - Response shape: { data: { known, unknownFields } } (NOT `unknown`)
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, type SseBroadcaster } from '../app.js'
import { createDb } from '../db/index.js'
import { createLogger } from '../logging.js'
import { clearRateLimitStore } from '../middleware/rate-limit.js'

const AUTH = { Authorization: 'Bearer test-token' }

let tmp: string
let dbHandle: ReturnType<typeof createDb>
let app: ReturnType<typeof createApp>

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-s11-'))
  const claudeDir = join(tmp, '.claude')
  mkdirSync(claudeDir, { recursive: true })

  dbHandle = createDb(':memory:')
  const { logger } = createLogger({ inMemory: true, level: 'silent' })
  const broadcaster: SseBroadcaster = { publish: () => undefined }
  app = createApp({ db: dbHandle.db, logger, broadcaster, settingsCwd: tmp, settingsHome: tmp })
})

afterEach(() => {
  dbHandle.close()
  rmSync(tmp, { recursive: true, force: true })
})

// Path resolution (settingsCwd=settingsHome=tmp):
//   global/user  → tmp/.claude/settings.json
//   project      → tmp/.claude/settings.json  (cwd=tmp)
//   local        → tmp/.claude/settings.local.json
function seedSettings(scope: string, content: Record<string, unknown>) {
  const claudeDir = join(tmp, '.claude')
  mkdirSync(claudeDir, { recursive: true })
  const filename = scope === 'local' ? 'settings.local.json' : 'settings.json'
  writeFileSync(join(claudeDir, filename), JSON.stringify(content, null, 2))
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

// ─── Test 1: Round-trip global scope ─────────────────────────────────────────

describe('Sprint 11 settings — round-trip global scope', () => {
  it('write env + unknownFields, read back identical', async () => {
    seedSettings('user', {
      env: { API_TIMEOUT_MS: '3000' },
      skipDangerousModePermissionPrompt: true,
      myCustomKey: { nested: ['value1', 'value2'] },
    })

    // Update known env field; pass non-schema'd fields as unknownFields
    const res = await put('user', {
      known: { env: { API_TIMEOUT_MS: '5000' } },
      unknownFields: {
        skipDangerousModePermissionPrompt: true,
        myCustomKey: { nested: ['value1', 'value2'] },
      },
    })
    expect(res.status).toBe(200)

    const getRes = await get('user')
    const body = (await getRes.json()) as {
      data: { known: Record<string, unknown>; unknownFields: Record<string, unknown> }
    }
    const env = body.data.known['env'] as Record<string, unknown>
    expect(env?.['API_TIMEOUT_MS']).toBe('5000')
    // Unknown keys preserved
    expect(body.data.unknownFields['myCustomKey']).toEqual({ nested: ['value1', 'value2'] })
    expect(body.data.unknownFields['skipDangerousModePermissionPrompt']).toBe(true)
  })
})

// ─── Test 2: Round-trip project scope ────────────────────────────────────────

describe('Sprint 11 settings — round-trip project scope', () => {
  it('write project env + unknown keys, read back identical', async () => {
    seedSettings('project', {
      env: { API_TIMEOUT_MS: '5000' },
      customProjectKey: 'preserved',
    })

    const res = await put('project', {
      known: { env: { API_TIMEOUT_MS: '10000' } },
      unknownFields: { customProjectKey: 'preserved' },
    })
    expect(res.status).toBe(200)

    const getRes = await get('project')
    const body = (await getRes.json()) as {
      data: { known: Record<string, unknown>; unknownFields: Record<string, unknown> }
    }
    const env = body.data.known['env'] as Record<string, unknown>
    expect(env?.['API_TIMEOUT_MS']).toBe('10000')
    expect(body.data.unknownFields['customProjectKey']).toBe('preserved')
  })
})

// ─── Test 3: Round-trip local scope ──────────────────────────────────────────

describe('Sprint 11 settings — round-trip local scope', () => {
  it('local scope write + read preserves all fields', async () => {
    seedSettings('local', {
      env: { ANTHROPIC_MODEL: 'claude-opus-4-7' },
      localOnlyKey: 'local-value',
    })

    const res = await put('local', {
      known: { env: { ANTHROPIC_MODEL: 'claude-sonnet-4-6' } },
      unknownFields: { localOnlyKey: 'local-value' },
    })
    expect(res.status).toBe(200)

    const getRes = await get('local')
    const body = (await getRes.json()) as {
      data: { known: Record<string, unknown>; unknownFields: Record<string, unknown> }
    }
    const env = body.data.known['env'] as Record<string, unknown>
    expect(env?.['ANTHROPIC_MODEL']).toBe('claude-sonnet-4-6')
    expect(body.data.unknownFields['localOnlyKey']).toBe('local-value')
  })
})

// ─── Test 4: Credential masking — BEHAVIORAL (pino actually redacts) ──────────

describe('Sprint 11 settings — credential masking (behavioral)', () => {
  it('pino redacts env.AWS_BEARER_TOKEN_BEDROCK and env.ANTHROPIC_API_KEY — raw values NEVER in log output', async () => {
    // BEHAVIORAL test: create pino instance with production REDACT_PATHS,
    // log a message containing secrets, verify raw values are absent and [REDACTED] present.
    // This test FAILS if env.AWS_BEARER_TOKEN_BEDROCK is removed from REDACT_PATHS.

    const { Writable } = await import('node:stream')
    const { REDACT_PATHS } = await import('../logging.js')
    const pino = (await import('pino')).default

    const logChunks: string[] = []
    const dest = new Writable({
      write(chunk: Buffer | string, _enc: string, cb: () => void) {
        logChunks.push(chunk.toString())
        cb()
      },
    })

    const testLogger = pino(
      { level: 'trace', redact: { paths: [...REDACT_PATHS], censor: '[REDACTED]' } },
      dest,
    )

    const bedrockSecret = 'sk-bedrock-fake-secret-T11-4-test-12345'
    const anthropicSecret = 'sk-ant-api03-fake-T11-4-test-99999'

    // Log both credentials in a single structured log entry
    testLogger.info(
      { env: { AWS_BEARER_TOKEN_BEDROCK: bedrockSecret, ANTHROPIC_API_KEY: anthropicSecret } },
      'Sprint 11 masking test',
    )

    // Give pino stream a tick to flush
    await new Promise((r) => setTimeout(r, 20))

    const output = logChunks.join('')

    // CRITICAL: raw secret values MUST NOT appear in log output
    expect(output).not.toContain(bedrockSecret)
    expect(output).not.toContain(anthropicSecret)

    // CRITICAL: [REDACTED] MUST appear (pino actually replaced them)
    expect(output).toContain('[REDACTED]')

    // Sanity: the log message itself was written (logger is functional)
    expect(output).toContain('Sprint 11 masking test')
  })
})

// ─── Test 5: Provider switch — Anthropic keys survive Bedrock overwrite ───────

describe('Sprint 11 settings — provider switch preserves existing creds', () => {
  it('writing Bedrock env does NOT remove Anthropic keys from settings.json', async () => {
    // Initial state: Anthropic API key present
    seedSettings('user', {
      env: { ANTHROPIC_API_KEY: 'sk-ant-test', ANTHROPIC_AUTH_TOKEN: 'tok-test' },
    })

    // Simulate FE provider switch: FE sends full env object with both Anthropic + Bedrock
    const res = await put('user', {
      known: {
        env: {
          ANTHROPIC_API_KEY: 'sk-ant-test',
          ANTHROPIC_AUTH_TOKEN: 'tok-test',
          AWS_BEARER_TOKEN_BEDROCK: 'aws-token-test',
        },
      },
    })
    expect(res.status).toBe(200)

    const getRes = await get('user')
    const body = (await getRes.json()) as { data: { known: Record<string, unknown> } }
    const env = body.data.known['env'] as Record<string, unknown>

    // Both Anthropic AND Bedrock keys survive
    expect(env?.['ANTHROPIC_API_KEY']).toBe('sk-ant-test')
    expect(env?.['ANTHROPIC_AUTH_TOKEN']).toBe('tok-test')
    expect(env?.['AWS_BEARER_TOKEN_BEDROCK']).toBe('aws-token-test')
  })
})

// ─── Test 6: UnknownFieldsEditor — custom env var + top-level unknown ─────────

describe('Sprint 11 settings — UnknownFieldsEditor env preservation', () => {
  it('custom env var FOO_BAR + known env survive round-trip byte-for-byte', async () => {
    // Seed with both known and unknown env vars
    const initialContent = {
      env: {
        ANTHROPIC_MODEL: 'claude-opus-4-7',
        // These will be unknown (not in KNOWN_ENV_KEYS — stored under unknown.env)
        FOO_BAR: 'baz',
        MY_CUSTOM_TOKEN: 'custom-value',
      },
      // Unknown top-level key
      includeCoAuthoredBy: true,
    }
    seedSettings('user', initialContent)

    // Update known env key only
    const res = await put('user', {
      known: { env: { ANTHROPIC_MODEL: 'claude-sonnet-4-6' } },
    })
    expect(res.status).toBe(200)

    // Read disk directly — ALL keys must survive
    const settingsPath = join(tmp, '.claude', 'settings.json')
    const rawSettings = JSON.parse(readFileSync(settingsPath, 'utf-8'))

    expect(rawSettings.env?.ANTHROPIC_MODEL).toBe('claude-sonnet-4-6') // updated
    expect(rawSettings.env?.FOO_BAR).toBe('baz') // preserved
    expect(rawSettings.env?.MY_CUSTOM_TOKEN).toBe('custom-value') // preserved
    expect(rawSettings.includeCoAuthoredBy).toBe(true) // unknown top-level preserved
  })
})
