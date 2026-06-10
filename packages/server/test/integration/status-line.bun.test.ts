/**
 * Sprint 23 T23-4 — Status Line Config integration tests (Gate 2).
 *
 * Pre-scaffolded by tester (Gate 0, 2026-05-02). Gate 2 impl filled after BE ships.
 *
 * Settings.json manipulation (NOT file CRUD — same pattern as Sprints 21/22).
 * Manipulates `statusLine` field in settings.json (single object, not a list).
 *
 * Real fixture shape from ~/.claude/settings.json:
 *   statusLine: { type: 'command', command: 'npx -y ccstatusline@latest', padding: 0 }
 *
 * ADR-007 HARD: every PUT/DELETE preserves model/theme/mcpServers/enabledPlugins/etc.
 * No reserved names for status-line (DELETE sets to {type:'none'}, preserves the key).
 *
 * Endpoints:
 *   GET    /api/status-line?scope=user|project|all
 *   PUT    /api/status-line/:scope   body:{type:'command'|'none', command?:string, padding?:number}
 *   DELETE /api/status-line/:scope  → {cleared:true}, sets statusLine={type:'none'}
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, type SseBroadcaster } from '../../src/app.js'
import { createDb, type CcmDb } from '../../src/db/index.js'
import { createLogger } from '../../src/logging.js'
import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'

const AUTH = { Authorization: 'Bearer test-token' }

// Keys that must NOT change across any PUT/DELETE (ADR-007)
const OTHER_SETTINGS = {
  model: 'claude-opus-4-7',
  advisorModel: 'claude-haiku-4-5',
  theme: 'dark',
  mcpServers: { ccm: { type: 'http', url: 'http://127.0.0.1:3456/mcp' } },
  enabledPlugins: { 'intent-mirror@claude-plugins-official': true },
  extraKnownMarketplaces: { 'my-market': { source: { source: 'github', repo: 'org/repo' } } },
}

let tmp: string
let dbHandle: ReturnType<typeof createDb>
let db: CcmDb
let app: ReturnType<typeof createApp>

function seedSettings(statusLine?: Record<string, unknown>) {
  const claudeDir = join(tmp, '.claude')
  mkdirSync(claudeDir, { recursive: true })
  const settings: Record<string, unknown> = { ...OTHER_SETTINGS }
  if (statusLine !== undefined) settings['statusLine'] = statusLine
  writeFileSync(join(claudeDir, 'settings.json'), JSON.stringify(settings))
}

function readSettings(): Record<string, unknown> {
  return JSON.parse(readFileSync(join(tmp, '.claude', 'settings.json'), 'utf-8'))
}

function readStatusLine(): Record<string, unknown> | undefined {
  return readSettings()['statusLine'] as Record<string, unknown> | undefined
}

function readOtherKeys(): Record<string, unknown> {
  const s = readSettings()
  const { statusLine: _sl, ...rest } = s as Record<string, unknown>
  return rest
}

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-status-line-'))
  dbHandle = createDb(':memory:')
  db = dbHandle.db
  const { logger } = createLogger({ inMemory: true, level: 'silent' })
  const broadcaster: SseBroadcaster = { publish: () => undefined }
  app = createApp({ db, logger, broadcaster, settingsCwd: tmp, settingsHome: tmp })
})

afterEach(() => {
  dbHandle.close()
  rmSync(tmp, { recursive: true, force: true })
})

async function req(method: string, path: string, body?: unknown) {
  return app.request(path, {
    method,
    headers: body ? { 'content-type': 'application/json', ...AUTH } : AUTH,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
}

describe('GET /api/status-line', () => {
  it('GET returns current statusLine config (type/command/padding) from settings.json; scope=user', async () => {
    seedSettings({ type: 'command', command: 'npx -y ccstatusline@latest', padding: 0 })

    const res = await req('GET', '/api/status-line?scope=user')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: { scope: string; config: { type: string; command?: string; padding?: number } | null }
    }
    expect(body.success).toBe(true)
    expect(body.data.scope).toBe('user')
    expect(body.data.config).not.toBeNull()
    expect(body.data.config!.type).toBe('command')
    expect(body.data.config!.command).toBe('npx -y ccstatusline@latest')
    expect(body.data.config!.padding).toBe(0)
  })
})

describe('PUT /api/status-line/:scope — validation', () => {
  it('PUT type=command requires command field; missing command → 422', async () => {
    seedSettings({})

    // No command field at all
    const res = await req('PUT', '/api/status-line/user', { type: 'command' })
    expect(res.status).toBe(422)

    // Settings must not have changed to a broken state
    const sl = readStatusLine()
    // Still the original seed value (empty object)
    expect(sl).toBeDefined()
  })

  it('PUT empty string command → 422 (min_length=1 guard)', async () => {
    seedSettings({})

    const res = await req('PUT', '/api/status-line/user', { type: 'command', command: '' })
    expect(res.status).toBe(422)
  })

  it('PUT type=none → 200, sets statusLine={type:"none"} in settings.json', async () => {
    seedSettings({ type: 'command', command: 'npx -y ccstatusline@latest', padding: 0 })

    const res = await req('PUT', '/api/status-line/user', { type: 'none' })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { success: boolean; data: { type: string } }
    expect(body.success).toBe(true)
    expect(body.data.type).toBe('none')

    // Settings.json: statusLine now has type=none, command absent
    const sl = readStatusLine()!
    expect(sl['type']).toBe('none')
    expect(sl['command']).toBeUndefined()
  })
})

describe('PUT /api/status-line/:scope — ADR-007', () => {
  it('PUT preserves all other settings keys (model/theme/mcpServers/enabledPlugins/extraKnownMarketplaces/advisorModel) [HARD]', async () => {
    seedSettings({ type: 'none' })

    const res = await req('PUT', '/api/status-line/user', {
      type: 'command',
      command: 'npx -y ccstatusline@latest',
      padding: 2,
    })
    expect(res.status).toBe(200)

    // ADR-007 HARD: all other settings must survive unchanged
    const others = readOtherKeys()
    expect(others['model']).toBe(OTHER_SETTINGS.model)
    expect(others['advisorModel']).toBe(OTHER_SETTINGS.advisorModel)
    expect(others['theme']).toBe(OTHER_SETTINGS.theme)
    expect((others['mcpServers'] as Record<string, unknown>)['ccm']).toBeDefined()
    expect(
      (others['enabledPlugins'] as Record<string, unknown>)[
        'intent-mirror@claude-plugins-official'
      ],
    ).toBe(true)
    expect((others['extraKnownMarketplaces'] as Record<string, unknown>)['my-market']).toBeDefined()

    // New statusLine correctly set
    const sl = readStatusLine()!
    expect(sl['type']).toBe('command')
    expect(sl['command']).toBe('npx -y ccstatusline@latest')
    expect(sl['padding']).toBe(2)
  })
})

describe('DELETE /api/status-line/:scope', () => {
  it('DELETE clears statusLine (sets type=none); other settings keys preserved (ADR-007)', async () => {
    seedSettings({ type: 'command', command: 'npx -y ccstatusline@latest', padding: 0 })

    const res = await req('DELETE', '/api/status-line/user')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { success: boolean; data: { cleared: boolean } }
    expect(body.success).toBe(true)
    expect(body.data.cleared).toBe(true)

    // statusLine now set to {type:'none'} (key preserved, not removed)
    const sl = readStatusLine()!
    expect(sl).toBeDefined()
    expect(sl['type']).toBe('none')
    expect(sl['command']).toBeUndefined()

    // ADR-007: other settings keys unchanged
    const others = readOtherKeys()
    expect(others['model']).toBe(OTHER_SETTINGS.model)
    expect(others['advisorModel']).toBe(OTHER_SETTINGS.advisorModel)
    expect(others['theme']).toBe(OTHER_SETTINGS.theme)
    expect((others['mcpServers'] as Record<string, unknown>)['ccm']).toBeDefined()
  })
})
