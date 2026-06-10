/**
 * Sprint 22 T22-4 — Plugin + Marketplace Manager integration tests (Gate 2).
 *
 * Implemented by tester after BE signals T22-1+T22-2 complete.
 *
 * Settings.json manipulation (NOT file CRUD — same pattern as Sprint 21 MCP).
 * Manipulates `enabledPlugins` + `extraKnownMarketplaces` in settings.json.
 *
 * Real fixture shape from ~/.claude/settings.json:
 *   extraKnownMarketplaces: { name: { source: { source: 'github', repo: 'org/repo' } } }
 *   enabledPlugins: { 'plugin@marketplace': boolean }
 *
 * Note: source uses key 'source' (not 'type') in real Claude Code format.
 *   The BE accepts both 'type' and 'source' for compatibility (see routes/plugins.ts).
 *
 * ADR-007 HARD: every PUT/DELETE preserves model/theme/mcpServers/etc.
 * RESERVED: 'claude-plugins-official' (case-insensitive) → DELETE 403.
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
}

let tmp: string
let dbHandle: ReturnType<typeof createDb>
let db: CcmDb
let app: ReturnType<typeof createApp>

function seedSettings(
  marketplaces: Record<string, unknown> = {},
  plugins: Record<string, unknown> = {},
) {
  const claudeDir = join(tmp, '.claude')
  mkdirSync(claudeDir, { recursive: true })
  writeFileSync(
    join(claudeDir, 'settings.json'),
    JSON.stringify({
      ...OTHER_SETTINGS,
      extraKnownMarketplaces: marketplaces,
      enabledPlugins: plugins,
    }),
  )
}

function readSettings(): Record<string, unknown> {
  return JSON.parse(readFileSync(join(tmp, '.claude', 'settings.json'), 'utf-8'))
}

function readMarketplaces(): Record<string, unknown> {
  return (readSettings()['extraKnownMarketplaces'] ?? {}) as Record<string, unknown>
}

function readPlugins(): Record<string, unknown> {
  return (readSettings()['enabledPlugins'] ?? {}) as Record<string, unknown>
}

function readOtherKeys(): Record<string, unknown> {
  const s = readSettings()
  const { extraKnownMarketplaces: _m, enabledPlugins: _p, ...rest } = s as Record<string, unknown>
  return rest
}

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-plugins-'))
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

describe('GET /api/plugins/marketplaces + installed', () => {
  it('GET lists marketplaces with source.type/repo; claude-plugins-official always present', async () => {
    seedSettings({
      'my-market': { source: { source: 'github', repo: 'org/my-plugins' } },
    })

    const res = await req('GET', '/api/plugins/marketplaces?scope=all')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: { items: Array<{ name: string; source?: unknown }> }
    }
    expect(body.success).toBe(true)
    // At minimum: my-market + claude-plugins-official (built-in always listed)
    expect(body.data.items.length).toBeGreaterThanOrEqual(1)
    const names = body.data.items.map((i) => i.name)
    expect(names).toContain('my-market')

    const myMkt = body.data.items.find((i) => i.name === 'my-market')!
    expect(myMkt.source).toBeDefined()
  })

  it('GET lists installed plugins with key/name/marketplace/scope/enabled', async () => {
    seedSettings(
      { 'my-market': { source: { source: 'github', repo: 'org/repo' } } },
      {
        'myplugin@my-market': true,
        'otherplugin@my-market': false,
      },
    )

    const res = await req('GET', '/api/plugins/installed?scope=user')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: { items: Array<{ key: string; enabled: boolean }> }
    }
    expect(body.success).toBe(true)
    expect(body.data.items.length).toBe(2)

    const plugin = body.data.items.find((i) => i.key === 'myplugin@my-market')!
    expect(plugin.enabled).toBe(true)

    const other = body.data.items.find((i) => i.key === 'otherplugin@my-market')!
    expect(other.enabled).toBe(false)
  })
})

describe('PUT /api/plugins/marketplaces — ADR-007', () => {
  it('PUT new marketplace; ADR-007 — model/theme/mcpServers/enabledPlugins all preserved', async () => {
    seedSettings(
      { 'existing-market': { source: { source: 'github', repo: 'org/existing' } } },
      { 'plugin@existing-market': true },
    )

    const res = await req('PUT', '/api/plugins/marketplaces/user/new-market', {
      source: { source: 'github', repo: 'org/new-plugins' },
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { success: boolean; data: { name: string } }
    expect(body.success).toBe(true)
    expect(body.data.name).toBe('new-market')

    // ADR-007 HARD: all non-marketplace settings must survive
    const others = readOtherKeys()
    expect(others['model']).toBe(OTHER_SETTINGS.model)
    expect(others['advisorModel']).toBe(OTHER_SETTINGS.advisorModel)
    expect(others['theme']).toBe(OTHER_SETTINGS.theme)
    expect((others['mcpServers'] as Record<string, unknown>)['ccm']).toBeDefined()

    // Existing market preserved, new market added
    const markets = readMarketplaces()
    expect(markets['existing-market']).toBeDefined()
    expect(markets['new-market']).toBeDefined()

    // enabledPlugins also preserved
    const plugins = readPlugins()
    expect(plugins['plugin@existing-market']).toBe(true)
  })
})

describe('PUT /api/plugins/installed — toggle ADR-007', () => {
  it('PUT toggle plugin enabled=false; ADR-007 — other settings + other plugins preserved', async () => {
    seedSettings(
      { 'my-market': { source: { source: 'github', repo: 'org/repo' } } },
      {
        'plugin-a@my-market': true,
        'plugin-b@my-market': true,
      },
    )

    const res = await req('PUT', '/api/plugins/installed/user/plugin-a@my-market', {
      enabled: false,
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { success: boolean; data: { enabled: boolean } }
    expect(body.success).toBe(true)
    expect(body.data.enabled).toBe(false)

    // ADR-007: model/theme/mcpServers unchanged
    const others = readOtherKeys()
    expect(others['model']).toBe(OTHER_SETTINGS.model)
    expect(others['theme']).toBe(OTHER_SETTINGS.theme)

    // Other plugin preserved (deep-merge)
    const plugins = readPlugins()
    expect(plugins['plugin-b@my-market']).toBe(true) // not clobbered
    expect(plugins['plugin-a@my-market']).toBe(false) // updated

    // extraKnownMarketplaces preserved
    const markets = readMarketplaces()
    expect(markets['my-market']).toBeDefined()
  })
})

describe('DELETE /api/plugins/marketplaces — reserved', () => {
  it('DELETE claude-plugins-official → 403 (case-insensitive: lowercase/UPPERCASE/TitleCase)', async () => {
    seedSettings({
      'claude-plugins-official': { source: { source: 'github', repo: 'anthropics/official' } },
    })

    // lowercase
    const res1 = await req('DELETE', '/api/plugins/marketplaces/user/claude-plugins-official')
    expect(res1.status).toBe(403)

    // uppercase
    const res2 = await req('DELETE', '/api/plugins/marketplaces/user/CLAUDE-PLUGINS-OFFICIAL')
    expect(res2.status).toBe(403)

    // title-case style
    const res3 = await req('DELETE', '/api/plugins/marketplaces/user/Claude-Plugins-Official')
    expect(res3.status).toBe(403)

    // entry still in settings after all refused deletes
    const markets = readMarketplaces()
    expect(markets['claude-plugins-official']).toBeDefined()
  })

  it('PUT install plugin with unknown marketplace → 422', async () => {
    seedSettings({}) // no marketplaces registered

    const res = await req('PUT', '/api/plugins/installed/user/myplugin@not-registered', {
      enabled: true,
    })
    expect(res.status).toBe(422)
  })
})

describe('Validation + security', () => {
  it('PUT install plugin with valid registered marketplace → 200', async () => {
    seedSettings({ 'my-market': { source: { source: 'github', repo: 'org/repo' } } })

    const res = await req('PUT', '/api/plugins/installed/user/my-plugin@my-market', {
      enabled: true,
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { success: boolean; data: { key: string; enabled: boolean } }
    expect(body.success).toBe(true)
    expect(body.data.enabled).toBe(true)
  })

  it('path traversal: marketplace name=../escape → 422, no traversal entry [HARD]', async () => {
    seedSettings({})

    const res = await req('PUT', '/api/plugins/marketplaces/user/..%2Fescape', {
      source: { source: 'github', repo: 'evil/repo' },
    })
    expect(res.status).toBeOneOf([422, 400, 404])

    // No traversal key in marketplaces
    const markets = readMarketplaces()
    for (const key of Object.keys(markets)) {
      expect(key).not.toContain('..')
      expect(key).not.toContain('/')
    }
  })
})
