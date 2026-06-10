/**
 * Sprint 21 T21-4 — MCP Server Manager integration tests (Gate 2).
 *
 * Implemented by tester after BE signals T21-1+T21-2 complete.
 *
 * Settings.json manipulation (NOT file CRUD — different from Sprints 19/20).
 * Reuses Sprint 3 writeSettingsJson. User scope → settingsHome/.claude/settings.json.
 *
 * ADR-007 HARD: every PUT and DELETE must leave model/theme/advisorModel etc. unchanged.
 * RESERVED: 'ccm' (case-insensitive) → DELETE 403.
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, type SseBroadcaster } from '../../src/app.js'
import { createDb, type CcmDb } from '../../src/db/index.js'
import { createLogger } from '../../src/logging.js'
import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'

const AUTH = { Authorization: 'Bearer test-token' }

let tmp: string
let dbHandle: ReturnType<typeof createDb>
let db: CcmDb
let app: ReturnType<typeof createApp>

// Settings with non-mcpServers keys for ADR-007 verification
const OTHER_SETTINGS = {
  model: 'claude-opus-4-7',
  advisorModel: 'claude-haiku-4-5',
  theme: 'dark',
  enabledPlugins: ['intent-mirror'],
}

function seedSettings(mcpServers: Record<string, unknown> = {}) {
  const claudeDir = join(tmp, '.claude')
  mkdirSync(claudeDir, { recursive: true })
  writeFileSync(join(claudeDir, 'settings.json'), JSON.stringify({ ...OTHER_SETTINGS, mcpServers }))
}

function readMcpServers(): Record<string, unknown> {
  const raw = JSON.parse(readFileSync(join(tmp, '.claude', 'settings.json'), 'utf-8'))
  return (raw.mcpServers ?? {}) as Record<string, unknown>
}

function readNonMcpKeys(): Record<string, unknown> {
  const raw = JSON.parse(readFileSync(join(tmp, '.claude', 'settings.json'), 'utf-8'))
  const { mcpServers: _mcp, ...rest } = raw as Record<string, unknown>
  return rest
}

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-mcp-srv-'))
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

describe('GET /api/mcp/servers', () => {
  it('GET lists mcpServers entries from settings.json with scope/name/type/command/url', async () => {
    seedSettings({
      myserver: { type: 'stdio', command: 'npx', args: ['-y', '@myorg/mcp'] },
      myhttp: { type: 'http', url: 'http://localhost:8080/mcp' },
    })

    const res = await req('GET', '/api/mcp/servers?scope=user')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: { items: Array<{ scope: string; name: string; type: string }> }
    }
    expect(body.success).toBe(true)
    expect(body.data.items.length).toBe(2)

    const names = body.data.items.map((i) => i.name).sort()
    expect(names).toEqual(['myhttp', 'myserver'])

    const stdio = body.data.items.find((i) => i.name === 'myserver')!
    expect(stdio.type).toBe('stdio')
    expect(stdio.scope).toBe('user')

    const http = body.data.items.find((i) => i.name === 'myhttp')!
    expect(http.type).toBe('http')
  })

  it('GET /api/mcp/servers/:scope/:name returns single entry; unknown → 404', async () => {
    seedSettings({ myhttp: { type: 'http', url: 'http://localhost:8080/mcp' } })

    const res = await req('GET', '/api/mcp/servers/user/myhttp')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: { name: string; type: string; url?: string }
    }
    expect(body.success).toBe(true)
    expect(body.data.name).toBe('myhttp')
    expect(body.data.type).toBe('http')
    expect(body.data.url).toBe('http://localhost:8080/mcp')

    const notFound = await req('GET', '/api/mcp/servers/user/no-such-server')
    expect(notFound.status).toBe(404)
  })
})

describe('PUT /api/mcp/servers', () => {
  it('PUT upserts mcpServers entry; ADR-007 — model/theme/advisorModel/enabledPlugins UNCHANGED', async () => {
    seedSettings({})

    const res = await req('PUT', '/api/mcp/servers/user/newserver', {
      type: 'stdio',
      command: 'uvx',
      args: ['mcp-server-time'],
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { success: boolean; data: { name: string } }
    expect(body.success).toBe(true)
    expect(body.data.name).toBe('newserver')

    // ADR-007 HARD: all other settings keys must survive unchanged
    const nonMcp = readNonMcpKeys()
    expect(nonMcp['model']).toBe(OTHER_SETTINGS.model)
    expect(nonMcp['advisorModel']).toBe(OTHER_SETTINGS.advisorModel)
    expect(nonMcp['theme']).toBe(OTHER_SETTINGS.theme)
    expect(nonMcp['enabledPlugins']).toEqual(OTHER_SETTINGS.enabledPlugins)

    // mcpServers entry created correctly
    const servers = readMcpServers()
    const entry = servers['newserver'] as Record<string, unknown>
    expect(entry['type']).toBe('stdio')
    expect(entry['command']).toBe('uvx')
    expect(entry['args']).toEqual(['mcp-server-time'])
  })

  it('PUT type=stdio requires command; type=http|sse requires url; wrong combo → 422', async () => {
    seedSettings({})

    // stdio without command → 422
    const noCmd = await req('PUT', '/api/mcp/servers/user/test1', { type: 'stdio' })
    expect(noCmd.status).toBe(422)

    // http without url → 422
    const noUrl = await req('PUT', '/api/mcp/servers/user/test2', { type: 'http' })
    expect(noUrl.status).toBe(422)

    // sse without url → 422
    const noUrlSse = await req('PUT', '/api/mcp/servers/user/test3', { type: 'sse' })
    expect(noUrlSse.status).toBe(422)

    // stdio with command → 200
    const withCmd = await req('PUT', '/api/mcp/servers/user/test4', {
      type: 'stdio',
      command: 'uvx',
    })
    expect(withCmd.status).toBe(200)

    // http with url → 200
    const withUrl = await req('PUT', '/api/mcp/servers/user/test5', {
      type: 'http',
      url: 'http://localhost/mcp',
    })
    expect(withUrl.status).toBe(200)
  })
})

describe('DELETE /api/mcp/servers', () => {
  it('DELETE removes one entry; OTHER mcpServers entries preserved (ADR-007 deep-merge)', async () => {
    seedSettings({
      'keep-me': { type: 'http', url: 'http://keep.example.com/mcp' },
      'delete-me': { type: 'stdio', command: 'uvx' },
    })

    const res = await req('DELETE', '/api/mcp/servers/user/delete-me')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { success: boolean; data: { deleted: boolean } }
    expect(body.success).toBe(true)
    expect(body.data.deleted).toBe(true)

    const servers = readMcpServers()
    expect(servers['delete-me']).toBeUndefined()
    // ADR-007 deep-merge: keep-me must still be there
    expect(servers['keep-me']).toBeDefined()
    const kept = servers['keep-me'] as Record<string, unknown>
    expect(kept['url']).toBe('http://keep.example.com/mcp')

    // Non-mcpServers keys also preserved
    const nonMcp = readNonMcpKeys()
    expect(nonMcp['model']).toBe(OTHER_SETTINGS.model)
  })

  it('DELETE ccm → 403 (case-insensitive); DELETE Ccm → 403; entry still in settings', async () => {
    seedSettings({ ccm: { type: 'http', url: 'http://127.0.0.1:3456/mcp' } })

    // lowercase ccm → 403
    const lowercase = await req('DELETE', '/api/mcp/servers/user/ccm')
    expect(lowercase.status).toBe(403)

    // Title-case Ccm → 403 (case-insensitive)
    const titlecase = await req('DELETE', '/api/mcp/servers/user/Ccm')
    expect(titlecase.status).toBe(403)

    // entry still present after refused deletes
    const servers = readMcpServers()
    expect(servers['ccm']).toBeDefined()
  })
})

describe('Validation + security', () => {
  it('422 on missing required type field in PUT body', async () => {
    seedSettings({})
    const res = await req('PUT', '/api/mcp/servers/user/no-type', { command: 'uvx' })
    expect(res.status).toBe(422)
  })

  it('path traversal: name=../escape → 422, no entry in settings.json [HARD]', async () => {
    seedSettings({})

    const res = await req('PUT', '/api/mcp/servers/user/..%2Fescape', {
      type: 'stdio',
      command: 'malicious',
    })
    expect(res.status).toBeOneOf([422, 400, 404])

    // No traversal key in mcpServers
    const servers = readMcpServers()
    for (const key of Object.keys(servers)) {
      expect(key).not.toContain('..')
      expect(key).not.toContain('/')
    }

    // Also test dots
    const res2 = await req('PUT', '/api/mcp/servers/user/..evil', {
      type: 'stdio',
      command: 'malicious',
    })
    expect(res2.status).toBeOneOf([422, 400, 404])
  })
})

// ─── Sprint 61E — GET /api/mcp/servers/:scope/:name/status (T61E-1..6) ────────
//
// Pre-scaffolded 2026-05-06. BE implements T61E-1..6.
// New endpoint: GET /api/mcp/servers/:scope/:name/status
// Returns { status: 'connected'|'error'|'disabled', tools?: string[], latencyMs?: number, error?: string }
// Results cached for 30s to avoid hammering MCP servers.
//
// All tests use :memory: SQLite with seeded MCP server configs.
// BE T61E-1..6 must implement the endpoint before these pass.

describe('GET /api/mcp/servers/:scope/:name/status — Sprint 61E (T61E-1..6)', () => {
  it.todo('returns 404 when server config not found')
  // Acceptance: GET /api/mcp/servers/user/no-such-server/status → 404
  // Error envelope: { success: false, error: { code: "not_found" } }

  it.todo('returns connected status for working stdio server')
  // Acceptance: given a seeded stdio server config with a valid command,
  //   GET /api/mcp/servers/user/my-stdio/status → 200
  //   body.data.status === 'connected'
  //   body.data.tools is an array (may be empty if server returns no tools)
  //   body.data.latencyMs is a number >= 0

  it.todo('returns error status with message for bad command')
  // Acceptance: given a stdio server with a non-existent command,
  //   GET /api/mcp/servers/user/bad-cmd/status → 200
  //   body.data.status === 'error'
  //   body.data.error is a non-empty string (e.g. "spawn ENOENT: command not found")

  it.todo('returns connected for working HTTP server')
  // Acceptance: given a seeded http server config with a reachable URL,
  //   GET /api/mcp/servers/user/my-http/status → 200
  //   body.data.status === 'connected'
  //   Requires a test HTTP MCP server running, or mock the HTTP client

  it.todo('returns error for unreachable HTTP URL')
  // Acceptance: given an http server config with URL http://127.0.0.1:19999/ (nothing listening),
  //   GET /api/mcp/servers/user/dead-http/status → 200
  //   body.data.status === 'error'
  //   body.data.error contains connection refused / timeout message

  it.todo('caches result for 30s (second call faster)')
  // Acceptance: two consecutive calls to the same server status endpoint:
  //   1st call: takes real time (connects to MCP server)
  //   2nd call (within 30s): returns same result, latencyMs ≈ 0 (cache hit)
  //   Verify: both responses have identical body; 2nd call is significantly faster
})
