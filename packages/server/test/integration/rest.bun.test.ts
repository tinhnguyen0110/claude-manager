// REST CRUD integration tests — Sprint 4 / T22.
// Runs under Bun's native test runner because the route handlers persist via
// `bun:sqlite`. Spins up an isolated in-memory DB + silent logger per test.

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { createApp, type SseBroadcaster } from '../../src/app.js'
import { createDb, hookDefinitions, providerProfiles, type CcmDb } from '../../src/db/index.js'
import { sessions, tasks, toolCalls, events } from '../../src/db/schema.js'
import { createLogger, type CcmLogger } from '../../src/logging.js'
import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'

const AUTH = { Authorization: 'Bearer test-token' }

let dbHandle: ReturnType<typeof createDb>
let db: CcmDb
let logger: CcmLogger
let disposeLogger: () => void
let broadcaster: SseBroadcaster
let app: ReturnType<typeof createApp>
let tmp: string

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-rest-'))
  dbHandle = createDb(':memory:')
  db = dbHandle.db
  const made = createLogger({ inMemory: true, level: 'silent' })
  logger = made.logger
  disposeLogger = made.dispose
  broadcaster = { publish: () => undefined }
  app = createApp({
    db,
    logger,
    broadcaster,
    settingsCwd: tmp,
    settingsHome: tmp,
  })
})

afterEach(() => {
  disposeLogger()
  dbHandle.close()
  rmSync(tmp, { recursive: true, force: true })
})

async function get(path: string, headers: Record<string, string> = AUTH) {
  return app.request(path, { headers })
}
async function post(path: string, body: unknown, headers: Record<string, string> = AUTH) {
  return app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}
async function put(path: string, body: unknown, headers: Record<string, string> = AUTH) {
  return app.request(path, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}
async function del(path: string, headers: Record<string, string> = AUTH) {
  return app.request(path, { method: 'DELETE', headers })
}

// Sprint 8E: hook receivers deleted — seed sessions/tasks/tool-calls directly via DB.
function seedSession(session_id: string, projectPath = '/tmp/x') {
  db.insert(sessions)
    .values({
      id: session_id,
      projectPath,
      status: 'active',
      logLevel: 'standard',
      startedAt: Date.now(),
      tokenInputTotal: 0,
      tokenOutputTotal: 0,
      costEstimate: 0,
    })
    .onConflictDoNothing()
    .run()
}

function seedSessionEnded(session_id: string) {
  db.insert(sessions)
    .values({
      id: session_id,
      status: 'ended',
      startedAt: Date.now() - 1000,
      endedAt: Date.now(),
      tokenInputTotal: 0,
      tokenOutputTotal: 0,
      costEstimate: 0,
    })
    .onConflictDoNothing()
    .run()
}

function seedTask(session_id: string, task_id: string, title: string) {
  db.insert(tasks)
    .values({
      id: task_id,
      sessionId: session_id,
      title,
      status: 'pending',
      toolCallCount: 0,
    })
    .onConflictDoNothing()
    .run()
}

function seedToolCall(session_id: string, toolName: string) {
  db.insert(toolCalls)
    .values({
      id: `tc_${toolName}_${Date.now()}_${Math.random()}`,
      sessionId: session_id,
      toolName,
      status: 'success',
      createdAt: Date.now(),
    })
    .onConflictDoNothing()
    .run()
}

function seedEvent(session_id: string, eventType: string) {
  db.insert(events)
    .values({
      sessionId: session_id,
      eventType,
      payload: {},
      createdAt: Date.now(),
    })
    .run()
}

// ───────────────────────────────────────────────────────────────────────────

describe('Auth gating', () => {
  // Sprint 15B T15B-A1: auth is opt-in; these tests set CCM_AUTH=required explicitly
  beforeEach(() => {
    process.env['CCM_AUTH'] = 'required'
  })
  afterEach(() => {
    delete process.env['CCM_AUTH']
  })

  it('GET /api/sessions without bearer → 401', async () => {
    const res = await app.request('/api/sessions')
    expect(res.status).toBe(401)
    const body = (await res.json()) as { success: false; error: { code: string } }
    expect(body.error.code).toBe('unauthorized')
  })

  it('GET /api/sessions with empty bearer → 401', async () => {
    const res = await app.request('/api/sessions', { headers: { Authorization: 'Bearer ' } })
    expect(res.status).toBe(401)
  })

  it('GET /api/sessions with non-bearer scheme → 401', async () => {
    const res = await app.request('/api/sessions', { headers: { Authorization: 'Basic abc' } })
    expect(res.status).toBe(401)
  })

  it('GET /api/sessions with bearer → 200', async () => {
    const res = await app.request('/api/sessions', { headers: AUTH })
    expect(res.status).toBe(200)
  })
})

describe('Sessions read', () => {
  it('GET /api/sessions returns paginated list with total', async () => {
    seedSession('s1')
    seedSession('s2')
    const res = await get('/api/sessions?limit=10&offset=0')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: true
      data: { items: { id: string }[]; total: number }
    }
    expect(body.data.total).toBe(2)
    expect(body.data.items.length).toBe(2)
  })

  it('GET /api/sessions filters by status', async () => {
    seedSession('s_active')
    seedSessionEnded('s_ended')
    const res = await get('/api/sessions?status=active')
    const body = (await res.json()) as { data: { items: { id: string }[]; total: number } }
    expect(body.data.total).toBe(1)
    expect(body.data.items[0]?.id).toBe('s_active')
  })

  it('GET /api/sessions/:id returns the session', async () => {
    seedSession('s_one')
    const res = await get('/api/sessions/s_one')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { id: string } }
    expect(body.data.id).toBe('s_one')
  })

  it('GET /api/sessions/:id returns 404 for unknown id', async () => {
    const res = await get('/api/sessions/nope')
    expect(res.status).toBe(404)
  })

  it('GET /api/sessions/:id/tasks returns tasks for the session', async () => {
    seedSession('s_t')
    seedTask('s_t', 't1', 'A')
    const res = await get('/api/sessions/s_t/tasks')
    const body = (await res.json()) as { data: { id: string }[] }
    expect(body.data).toHaveLength(1)
    expect(body.data[0]?.id).toBe('t1')
  })

  it('GET /api/sessions/:id/tool-calls applies filters', async () => {
    seedSession('s_tc')
    seedToolCall('s_tc', 'Bash')
    seedToolCall('s_tc', 'Edit')
    const all = (await (await get('/api/sessions/s_tc/tool-calls')).json()) as {
      data: { items: unknown[]; total: number }
    }
    expect(all.data.total).toBe(2)
    const filtered = (await (await get('/api/sessions/s_tc/tool-calls?toolName=Bash')).json()) as {
      data: { items: unknown[]; total: number }
    }
    expect(filtered.data.total).toBe(1)
  })

  it('GET /api/sessions/:id/timeline returns event entries', async () => {
    seedSession('s_tl')
    seedEvent('s_tl', 'tool_call')
    const res = await get('/api/sessions/s_tl/timeline?limit=20')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { kind: string; atMs: number }[] }
    expect(body.data.length).toBeGreaterThan(0)
    expect(body.data[0]?.kind).toBe('event')
  })
})

describe('Hooks management', () => {
  it('POST /api/hooks creates a custom hook definition', async () => {
    const res = await post('/api/hooks', {
      name: 'block-rm-rf',
      triggerEvent: 'PreToolUse',
      executionType: 'proxy',
      actionType: 'block',
    })
    expect(res.status).toBe(201)
    const body = (await res.json()) as { data: { id: string; isBuiltin: boolean } }
    expect(body.data.isBuiltin).toBe(false)
    const row = db.select().from(hookDefinitions).where(eq(hookDefinitions.id, body.data.id)).get()
    expect(row?.name).toBe('block-rm-rf')
  })

  it('POST /api/hooks rejects invalid body with 422', async () => {
    const res = await post('/api/hooks', { name: 'x' /* missing required fields */ })
    expect(res.status).toBe(422)
  })

  it('PUT /api/hooks/:id updates a custom definition', async () => {
    const create = await post('/api/hooks', {
      name: 'starting-name',
      triggerEvent: 'PostToolUse',
      executionType: 'proxy',
      actionType: 'observe',
    })
    const id = ((await create.json()) as { data: { id: string } }).data.id
    const res = await put(`/api/hooks/${id}`, { kind: 'definition', name: 'updated-name' })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { name: string } }
    expect(body.data.name).toBe('updated-name')
  })

  it('PUT /api/hooks/:id rejects modifying a built-in (403)', async () => {
    db.insert(hookDefinitions)
      .values({
        id: 'hd_builtin',
        name: 'builtin',
        triggerEvent: 'SessionStart',
        executionType: 'proxy',
        actionType: 'observe',
        isBuiltin: true,
        createdAt: Date.now(),
      })
      .run()
    const res = await put('/api/hooks/hd_builtin', { kind: 'definition', name: 'tampered' })
    expect(res.status).toBe(403)
  })

  it('DELETE /api/hooks/:id?kind=definition deletes a custom definition', async () => {
    const create = await post('/api/hooks', {
      name: 'del-me',
      triggerEvent: 'PreToolUse',
      executionType: 'proxy',
      actionType: 'observe',
    })
    const id = ((await create.json()) as { data: { id: string } }).data.id
    const res = await del(`/api/hooks/${id}?kind=definition`)
    expect(res.status).toBe(204)
    const row = db.select().from(hookDefinitions).where(eq(hookDefinitions.id, id)).get()
    expect(row).toBeUndefined()
  })

  it('DELETE /api/hooks/:id without kind query → 422', async () => {
    const res = await del('/api/hooks/anything')
    expect(res.status).toBe(422)
  })
})

describe('Analytics', () => {
  it('GET /api/analytics returns canonical totals + series + distribution', async () => {
    // Sprint 8E: seed analytics data directly via DB
    db.insert(sessions)
      .values({
        id: 's_a',
        status: 'ended',
        startedAt: Date.now() - 1000,
        endedAt: Date.now(),
        tokenInputTotal: 100,
        tokenOutputTotal: 50,
        costEstimate: 0.05,
      })
      .onConflictDoNothing()
      .run()
    seedToolCall('s_a', 'Bash')
    const res = await get('/api/analytics')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      data: {
        totals: { sessions: number; tokensInput: number; tokensOutput: number }
        tokenSeries: unknown[]
        toolDistribution: { tool_name: string; count: number }[]
      }
    }
    expect(body.data.totals.sessions).toBeGreaterThanOrEqual(1)
    expect(body.data.totals.tokensInput).toBe(100)
    expect(
      body.data.toolDistribution.find((t) => t.toolName === 'Bash')?.count,
    ).toBeGreaterThanOrEqual(1)
  })

  it('GET /api/analytics rejects negative sinceMs with 422', async () => {
    const res = await get('/api/analytics?sinceMs=-1')
    expect(res.status).toBe(422)
  })
})

describe('Server config', () => {
  it('GET /api/config returns current config + version', async () => {
    const res = await get('/api/config')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { version: string; port: number } }
    expect(body.data.version).toBeTruthy()
    expect(body.data.port).toBeGreaterThan(0)
  })

  it('PUT /api/config updates mutable fields', async () => {
    const res = await put('/api/config', { logLevel: 'full', dataRetentionDays: 60 })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { logLevel: string; dataRetentionDays: number } }
    expect(body.data.logLevel).toBe('full')
    expect(body.data.dataRetentionDays).toBe(60)
  })

  it('PUT /api/config rejects invalid logLevel with 422', async () => {
    const res = await put('/api/config', { logLevel: 'spam' })
    expect(res.status).toBe(422)
  })
})

describe('Settings IO routes', () => {
  it('GET /api/settings reads project settings via the Sprint 3 reader', async () => {
    // Seed project settings.json under tmp.
    const projDir = join(tmp, '.claude')
    const settingsPath = join(projDir, 'settings.json')
    await Bun.write(settingsPath, JSON.stringify({ theme: 'dark', mystery: 1 }))
    const res = await get('/api/settings?scope=project')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      data: { known: Record<string, unknown>; unknownFields: Record<string, unknown> }
    }
    expect(body.data.known.theme).toBe('dark')
    expect(body.data.unknownFields.mystery).toBe(1)
  })

  it('GET /api/settings?scope=user reads ~/.claude/settings.json (user→global alias)', async () => {
    // Seed user settings.json under tmp/home (we passed settingsHome=tmp on createApp).
    const userDir = join(tmp, '.claude')
    const userPath = join(userDir, 'settings.json')
    await Bun.write(userPath, JSON.stringify({ theme: 'dark-ansi', secret: 'rotate' }))
    const res = await get('/api/settings?scope=user')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      data: {
        scope: string
        known: Record<string, unknown>
        unknownFields: Record<string, unknown>
      }
    }
    expect(body.data.scope).toBe('user')
    expect(body.data.known.theme).toBe('dark-ansi')
    expect(body.data.unknownFields.secret).toBe('rotate')
  })

  it('PUT /api/settings?scope=user round-trips through the writer', async () => {
    const userPath = join(tmp, '.claude', 'settings.json')
    await Bun.write(userPath, JSON.stringify({ legacyKey: 1 }))
    const res = await put('/api/settings?scope=user', { known: { theme: 'dark' } })
    expect(res.status).toBe(200)
    const after = JSON.parse(await Bun.file(userPath).text())
    expect(after.theme).toBe('dark')
    expect(after.legacyKey).toBe(1)
  })

  it('PUT /api/settings round-trips through the unknown-keys-safe writer', async () => {
    const projDir = join(tmp, '.claude')
    const settingsPath = join(projDir, 'settings.json')
    await Bun.write(settingsPath, JSON.stringify({ unknownThing: { nested: 1 } }))
    const res = await put('/api/settings?scope=project', { known: { theme: 'light' } })
    expect(res.status).toBe(200)
    const file = await Bun.file(settingsPath).text()
    const parsed = JSON.parse(file)
    expect(parsed.theme).toBe('light')
    expect(parsed.unknownThing).toEqual({ nested: 1 })
  })

  it('PUT /api/settings with __proto__ → 422 unsafe_key', async () => {
    const res = await put('/api/settings?scope=project', {
      unknownFields: JSON.parse('{"__proto__": null}'),
    })
    expect(res.status).toBe(422)
    const body = (await res.json()) as { error: { code: string } }
    expect(body.error.code).toBe('unsafe_key')
  })
})

describe('Provider profiles', () => {
  it('POST /api/providers creates a profile + GET /api/providers lists it', async () => {
    const create = await post('/api/providers', {
      name: 'MiniMax Dev',
      providerType: 'custom',
      authType: 'bearer',
      authValue: 'mxk-test-secret-1234',
      modelMappings: { sonnet: 'M2.7', opus: 'M2.7', haiku: 'M2.7' },
      scope: 'global',
    })
    expect(create.status).toBe(201)
    const created = (
      (await create.json()) as {
        data: { id: string; authValue?: string }
      }
    ).data
    // Sprint 50D: plain authValue (no encryption) — single-user dev tool.
    expect(created.authValue).toBe('mxk-test-secret-1234')

    const list = await get('/api/providers')
    const body = (await list.json()) as { data: { id: string }[] }
    expect(body.data).toHaveLength(1)
    expect(body.data[0]?.id).toBe(created.id)
  })

  it('POST /api/providers/:id/activate flips the active flag exclusively per scope', async () => {
    const a = await post('/api/providers', {
      name: 'A',
      providerType: 'anthropic',
      authType: 'api_key',
      modelMappings: { sonnet: 's', opus: 'o', haiku: 'h' },
      scope: 'global',
    })
    const b = await post('/api/providers', {
      name: 'B',
      providerType: 'anthropic',
      authType: 'api_key',
      modelMappings: { sonnet: 's', opus: 'o', haiku: 'h' },
      scope: 'global',
    })
    const idA = ((await a.json()) as { data: { id: string } }).data.id
    const idB = ((await b.json()) as { data: { id: string } }).data.id
    await post(`/api/providers/${idA}/activate`, {})
    let list = (await (await get('/api/providers')).json()) as {
      data: { id: string; isActive: boolean }[]
    }
    expect(list.data.find((p) => p.id === idA)?.isActive).toBe(true)
    expect(list.data.find((p) => p.id === idB)?.isActive).toBe(false)

    await post(`/api/providers/${idB}/activate`, {})
    list = (await (await get('/api/providers')).json()) as {
      data: { id: string; isActive: boolean }[]
    }
    expect(list.data.find((p) => p.id === idA)?.isActive).toBe(false)
    expect(list.data.find((p) => p.id === idB)?.isActive).toBe(true)
  })

  it('DELETE /api/providers/:id refuses to delete the active profile (403)', async () => {
    db.insert(providerProfiles)
      .values({
        id: 'p1',
        name: 'active',
        providerType: 'anthropic',
        authType: 'api_key',
        modelMappings: { sonnet: 's', opus: 'o', haiku: 'h' },
        isActive: true,
        scope: 'global',
        createdAt: Date.now(),
      })
      .run()
    const res = await del('/api/providers/p1')
    expect(res.status).toBe(403)
  })

  it('DELETE /api/providers/:id deletes inactive profiles (204)', async () => {
    db.insert(providerProfiles)
      .values({
        id: 'p2',
        name: 'inactive',
        providerType: 'anthropic',
        authType: 'api_key',
        modelMappings: { sonnet: 's', opus: 'o', haiku: 'h' },
        isActive: false,
        scope: 'global',
        createdAt: Date.now(),
      })
      .run()
    const res = await del('/api/providers/p2')
    expect(res.status).toBe(204)
  })
})

describe('Rate limit', () => {
  // Sprint 15B T15B-A2: rate limit is opt-in; set CCM_RATE_LIMIT=on for this test
  beforeEach(() => {
    process.env['CCM_RATE_LIMIT'] = 'on'
  })
  afterEach(() => {
    delete process.env['CCM_RATE_LIMIT']
  })

  it('429 when caller exceeds the per-window cap', async () => {
    // Sprint 8B: default cap raised from 60 → 1000 req/min for v0.1
    // single-user dev (the original 60 caused silent drops during normal
    // dashboard use). The behaviour test still verifies 429 fires past
    // the cap; we just have to fire more requests now.
    const ip = `flood-${Math.random().toString(36).slice(2)}`
    // 1000 req allowed per default; fire 1010 to ensure we hit the cap.
    let lastStatus = 0
    for (let i = 0; i < 1010; i++) {
      const r = await app.request('/api/sessions', {
        headers: { ...AUTH, 'x-forwarded-for': ip },
      })
      lastStatus = r.status
      // Drain the body so Hono doesn't keep the connection pinned.
      void (await r.text())
      if (lastStatus === 429) break
    }
    expect(lastStatus).toBe(429)
  })
})
