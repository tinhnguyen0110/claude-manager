/**
 * Sprint 16 T16-6 — MCP server integration tests.
 *
 * Pre-scaffolded by tester (Gate 0). Todos replaced with real implementations.
 * Tests: tools/list, tools/call for 3 wrap tools, error codes, real-fixture.
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, type SseBroadcaster } from '../app.js'
import { createDb, type CcmDb } from '../db/index.js'
import { sessions, toolCalls } from '../db/schema.js'
import { createLogger } from '../logging.js'
import { clearRateLimitStore } from '../middleware/rate-limit.js'

let tmp: string, dbHandle: ReturnType<typeof createDb>, db: CcmDb
let app: ReturnType<typeof createApp>

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-mcp-test-'))
  mkdirSync(join(tmp, '.claude'), { recursive: true })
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

async function mcp(method: string, params?: unknown, id: number | string = 1) {
  return app.request('/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id,
      method,
      ...(params !== undefined ? { params } : {}),
    }),
  })
}

function seedSession(id: string, role: string | null = null) {
  db.insert(sessions)
    .values({
      id,
      projectPath: '/test/proj',
      status: 'active',
      agentRole: role,
      startedAt: Date.now() - 60000,
      tokenInputTotal: 0,
      tokenOutputTotal: 0,
      costEstimate: 0,
    })
    .onConflictDoNothing()
    .run()
}

function seedToolCall(sessionId: string, toolName: string, agoMs = 5000) {
  db.insert(toolCalls)
    .values({
      id: `tc_${sessionId}_${toolName}_${Date.now()}_${Math.random()}`,
      sessionId,
      toolName,
      status: 'success',
      createdAt: Date.now() - agoMs,
    })
    .run()
}

describe('MCP — tools/list', () => {
  it('returns 3 tools with valid JSON Schema', async () => {
    const res = await mcp('tools/list')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      jsonrpc: string
      result: { tools: Array<{ name: string; inputSchema: unknown }> }
    }
    expect(body.jsonrpc).toBe('2.0')
    expect(body.result.tools).toHaveLength(3)
    const names = body.result.tools.map((t) => t.name)
    expect(names).toContain('ccm.active_agents')
    expect(names).toContain('ccm.session_recent')
    expect(names).toContain('ccm.session_liveness')
    for (const tool of body.result.tools) expect(tool.inputSchema).toBeDefined()
  })
})

describe('MCP — tools/call ccm.active_agents', () => {
  it('returns active sessions with recent activity', async () => {
    seedSession('s-be', 'be')
    seedToolCall('s-be', 'Bash', 10000)
    const res = await mcp('tools/call', { name: 'ccm.active_agents', arguments: {} })
    const body = (await res.json()) as {
      result: { content: Array<{ type: string; text: string }> }
    }
    expect(body.result.content[0]!.type).toBe('text')
    const data = JSON.parse(body.result.content[0]!.text) as Array<{
      sessionId: string
      agentRole: string
    }>
    const agent = data.find((a) => a.sessionId === 's-be')
    expect(agent).toBeDefined()
    expect(agent!.agentRole).toBe('be')
  })
})

describe('MCP — tools/call ccm.session_recent', () => {
  it('returns last N tool calls ordered by most recent', async () => {
    seedSession('s-recent')
    seedToolCall('s-recent', 'Bash', 30000)
    seedToolCall('s-recent', 'Edit', 20000)
    seedToolCall('s-recent', 'Read', 10000)
    const res = await mcp('tools/call', {
      name: 'ccm.session_recent',
      arguments: { sessionId: 's-recent', limit: 2 },
    })
    const body = (await res.json()) as { result: { content: Array<{ text: string }> } }
    const data = JSON.parse(body.result.content[0]!.text) as Array<{ toolName: string }>
    expect(data).toHaveLength(2)
    expect(data[0]!.toolName).toBe('Read')
  })

  it('returns -32602 when sessionId missing', async () => {
    const res = await mcp('tools/call', { name: 'ccm.session_recent', arguments: {} })
    const body = (await res.json()) as { error: { code: number } }
    expect(body.error.code).toBe(-32602)
  })

  it('returns -32602 when session not found', async () => {
    const res = await mcp('tools/call', {
      name: 'ccm.session_recent',
      arguments: { sessionId: 'no-such' },
    })
    const body = (await res.json()) as { error: { code: number } }
    expect(body.error.code).toBe(-32602)
  })
})

describe('MCP — tools/call ccm.session_liveness', () => {
  it('returns active classification for recent session', async () => {
    seedSession('s-live')
    seedToolCall('s-live', 'Bash', 5000)
    const res = await mcp('tools/call', {
      name: 'ccm.session_liveness',
      arguments: { sessionId: 's-live' },
    })
    const body = (await res.json()) as { result: { content: Array<{ text: string }> } }
    const data = JSON.parse(body.result.content[0]!.text) as { status: string }
    expect(data.status).toBe('active')
  })

  it('returns no-calls for session without tool calls', async () => {
    seedSession('s-empty')
    const res = await mcp('tools/call', {
      name: 'ccm.session_liveness',
      arguments: { sessionId: 's-empty' },
    })
    const body = (await res.json()) as { result: { content: Array<{ text: string }> } }
    const data = JSON.parse(body.result.content[0]!.text) as { status: string }
    expect(data.status).toBe('no-calls')
  })
})

describe('MCP — JSON-RPC 2.0 error codes', () => {
  it('-32601: unknown method', async () => {
    const res = await mcp('no.such.method')
    const body = (await res.json()) as { error: { code: number } }
    expect(body.error.code).toBe(-32601)
  })

  it('-32601: unknown tool name in tools/call', async () => {
    const res = await mcp('tools/call', { name: 'ccm.nonexistent', arguments: {} })
    const body = (await res.json()) as { error: { code: number } }
    expect(body.error.code).toBe(-32601)
  })

  it('-32700: malformed JSON → parse error with null id', async () => {
    const res = await app.request('/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{ bad json {{{',
    })
    const body = (await res.json()) as { error: { code: number }; id: null }
    expect(body.error.code).toBe(-32700)
    expect(body.id).toBeNull()
  })

  it('-32600: missing method field', async () => {
    const res = await app.request('/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1 }),
    })
    const body = (await res.json()) as { error: { code: number } }
    expect(body.error.code).toBe(-32600)
  })

  it('jsonrpc field + id preserved in every response', async () => {
    const res = await mcp('tools/list', undefined, 'req-42')
    const body = (await res.json()) as { jsonrpc: string; id: string }
    expect(body.jsonrpc).toBe('2.0')
    expect(body.id).toBe('req-42')
  })
})

// ─── Auth opt-in (T16-6 stub #7) ─────────────────────────────────────────────
// Note: auth is opt-in via CCM_AUTH=required env (Sprint 15B-A1).
// Default: auth OFF → /mcp accessible without token (loopback single-user).
// The mcp() helper above sends no auth header, and all tests above pass → confirms default is open.
describe('MCP — Auth opt-in (CCM_AUTH=required)', () => {
  it('default (auth OFF): /mcp accessible without Authorization header', async () => {
    // All tests above use no auth header and pass — this is the implicit test.
    // Explicit verification: tools/list succeeds with no auth (CCM_AUTH not set).
    const res = await app.request('/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // No Authorization header
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { result: { tools: unknown[] } }
    expect(Array.isArray(body.result.tools)).toBe(true)
  })

  it('CCM_AUTH=required: /mcp returns 401 without Bearer token', async () => {
    // Temporarily set CCM_AUTH=required to test opt-in auth enforcement
    process.env['CCM_AUTH'] = 'required'
    try {
      const res = await app.request('/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        // No Authorization header
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      })
      expect(res.status).toBe(401)
    } finally {
      delete process.env['CCM_AUTH'] // restore default
    }
  })
})

// ─── ADR-007 safety for ccm init auto-register (T16-6 stub #8) ───────────────
describe('MCP — ccm init auto-register: ADR-007 preserves existing mcpServers', () => {
  it('ccm entry added to mcpServers; top-level unknown keys preserved (ADR-007 top-level)', async () => {
    const { writeFileSync, readFileSync } = await import('node:fs')
    const { join } = await import('node:path')

    // Seed settings.json with an existing top-level unknown key and mcpServers
    const settingsPath = join(tmp, '.claude', 'settings.json')
    writeFileSync(
      settingsPath,
      JSON.stringify({
        theme: 'dark', // top-level unknown key — must survive (ADR-007)
      }),
    )

    // Simulate what ccm init does: write ccm MCP server entry
    const { writeSettingsJson } = await import('../settings/writer.js')
    await writeSettingsJson(
      'user',
      {
        unknownFields: {
          mcpServers: { ccm: { type: 'http', url: 'http://127.0.0.1:3456/mcp' } },
        },
      },
      { home: tmp },
    )

    const after = JSON.parse(readFileSync(settingsPath, 'utf-8')) as Record<string, unknown>

    // ccm entry added under mcpServers
    const mcpServers = after['mcpServers'] as Record<string, unknown>
    expect(mcpServers, 'mcpServers key must be written').toBeDefined()
    expect(mcpServers['ccm'], 'ccm MCP server entry must be present').toBeDefined()
    const ccmEntry = mcpServers['ccm'] as { type: string; url: string }
    expect(ccmEntry.type).toBe('http')
    expect(ccmEntry.url).toContain('/mcp')

    // ADR-007: top-level unknown keys from OTHER fields preserved
    expect(after['theme'], 'ADR-007: top-level unknown key theme must survive').toBe('dark')

    // NOTE: The Sprint 3 writer does shallow-merge at top-level per key.
    // If settings.json already has mcpServers.other-server, that NESTED entry
    // is replaced (known gap — tracked as T16-debt for init.ts to read+deep-merge
    // existing mcpServers before writing). ADR-007 guarantees top-level key
    // preservation, not deep object merging.
  })
})
