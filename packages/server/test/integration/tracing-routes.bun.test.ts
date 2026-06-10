/**
 * Integration tests for /api/tracing/* routes (Sprint 8D T7).
 *
 * Uses real :memory: DB + real T1 JSONL fixtures (via coldStartCatchup).
 * Real-fixture rule: endpoints verified against data populated from actual
 * Claude Code transcripts, not synthetic curl bodies.
 *
 * Pattern mirrors rest.bun.test.ts (existing integration test harness).
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createApp, type SseBroadcaster } from '../../src/app.js'
import { createDb, type CcmDb } from '../../src/db/index.js'
import { createLogger, type CcmLogger } from '../../src/logging.js'
import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'
import { parseIncremental } from '../../src/tracing/parser/jsonl-incremental.js'
import { routeLine } from '../../src/tracing/parser/line-router.js'
import { coldStartCatchup } from '../../src/tracing/sync/cold-start-catchup.js'
import pino from 'pino'

const AUTH = { Authorization: 'Bearer test-token' }
const FIXTURES = resolve(__dirname, '../fixtures/real-jsonl-transcripts')

let dbHandle: ReturnType<typeof createDb>
let db: CcmDb
let logger: CcmLogger
let disposeLogger: () => void
let broadcaster: SseBroadcaster
let app: ReturnType<typeof createApp>
let tmp: string
let catchupDir: string

beforeEach(async () => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-tracing-'))
  catchupDir = mkdtempSync(join(tmpdir(), 'ccm-tracing-projects-'))

  dbHandle = createDb(':memory:')
  db = dbHandle.db
  const made = createLogger({ inMemory: true, level: 'silent' })
  logger = made.logger
  disposeLogger = made.dispose
  broadcaster = { publish: () => undefined }

  // Copy fixtures to catchupDir so coldStartCatchup discovers them
  const sessionId = '8a76475a-84ca-4d54-8ee2-756eb3345a57'
  copyFileSync(join(FIXTURES, 'postcompact-boundary.jsonl'), join(catchupDir, `${sessionId}.jsonl`))
  copyFileSync(
    join(FIXTURES, 'large-line-bash-stress.jsonl'),
    join(catchupDir, '7dc0e1c3-fc86-44f4-8b0b-23ecc152bfe3.jsonl'),
  )

  // Populate DB via cold-start catchup (real fixture data)
  await coldStartCatchup({
    rootDir: catchupDir,
    db,
    parser: parseIncremental,
    router: routeLine,
    logger: pino({ level: 'silent' }),
  })

  app = createApp({
    db,
    logger,
    broadcaster,
    settingsCwd: tmp,
    settingsHome: tmp,
    tracingState: {
      catchupCompletedAt: Date.now(),
      watcherDiagnostics: () => ({ active: [], passive: [], cursors: 2 }),
    },
  })
})

afterEach(() => {
  disposeLogger()
  dbHandle.close()
  rmSync(tmp, { recursive: true, force: true })
  rmSync(catchupDir, { recursive: true, force: true })
})

async function get(path: string, headers = AUTH) {
  return app.request(path, { headers })
}

// ─── GET /api/tracing/sessions ───────────────────────────────────────────────

describe('GET /api/tracing/sessions', () => {
  // Sprint 15B T15B-A1: auth opt-in — set required for this test
  beforeEach(() => {
    process.env['CCM_AUTH'] = 'required'
  })
  afterEach(() => {
    delete process.env['CCM_AUTH']
  })

  it('returns 401 without auth', async () => {
    const res = await get('/api/tracing/sessions', {})
    expect(res.status).toBe(401)
  })

  it('returns session list with items + total', async () => {
    const res = await get('/api/tracing/sessions')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: { items: unknown[]; total: number }
    }
    expect(body.success).toBe(true)
    expect(Array.isArray(body.data.items)).toBe(true)
    expect(typeof body.data.total).toBe('number')
    expect(body.data.total).toBeGreaterThan(0)
  })

  it('respects limit param (max 100)', async () => {
    const res = await get('/api/tracing/sessions?limit=1')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: unknown[] } }
    expect(body.data.items).toHaveLength(1)
  })

  it('rejects limit > 100 with 422', async () => {
    const res = await get('/api/tracing/sessions?limit=101')
    expect(res.status).toBe(422)
  })
})

// ─── GET /api/tracing/sessions/:id ───────────────────────────────────────────

describe('GET /api/tracing/sessions/:id', () => {
  it('returns 404 for unknown session', async () => {
    const res = await get('/api/tracing/sessions/does-not-exist')
    expect(res.status).toBe(404)
  })

  it('returns session by id with taskCount fields', async () => {
    const res = await get('/api/tracing/sessions')
    const list = (await res.json()) as { data: { items: Array<{ id: string }> } }
    const id = list.data.items[0]!.id

    const res2 = await get(`/api/tracing/sessions/${id}`)
    expect(res2.status).toBe(200)
    const body = (await res2.json()) as { data: { id: string; taskCount: number } }
    expect(body.data.id).toBe(id)
    expect(typeof body.data.taskCount).toBe('number')
  })
})

// ─── GET /api/tracing/sessions/:id/events ────────────────────────────────────

describe('GET /api/tracing/sessions/:id/events', () => {
  it('returns 404 for unknown session', async () => {
    const res = await get('/api/tracing/sessions/no-such/events')
    expect(res.status).toBe(404)
  })

  it('returns only tracing-derived events (sourceJsonlPath not null)', async () => {
    const res = await get('/api/tracing/sessions')
    const list = (await res.json()) as { data: { items: Array<{ id: string }> } }
    const id = list.data.items[0]!.id

    const res2 = await get(`/api/tracing/sessions/${id}/events`)
    expect(res2.status).toBe(200)
    const body = (await res2.json()) as {
      data: { items: Array<{ sourceJsonlPath: string | null }>; total: number }
    }
    expect(body.data.total).toBeGreaterThan(0)
    // All returned events must have sourceJsonlPath set (IS NOT NULL filter)
    expect(body.data.items.every((e) => e.sourceJsonlPath !== null)).toBe(true)
  })

  it('filters by eventType param', async () => {
    const res = await get('/api/tracing/sessions')
    const list = (await res.json()) as { data: { items: Array<{ id: string }> } }
    const id = list.data.items[0]!.id

    const res2 = await get(`/api/tracing/sessions/${id}/events?eventType=user_message`)
    expect(res2.status).toBe(200)
    const body = (await res2.json()) as { data: { items: Array<{ eventType: string }> } }
    expect(body.data.items.every((e) => e.eventType === 'user_message')).toBe(true)
  })

  it('rejects limit > 500 with 422', async () => {
    const res = await get('/api/tracing/sessions')
    const list = (await res.json()) as { data: { items: Array<{ id: string }> } }
    const id = list.data.items[0]!.id

    const res2 = await get(`/api/tracing/sessions/${id}/events?limit=501`)
    expect(res2.status).toBe(422)
  })
})

// ─── GET /api/tracing/sessions/:id/tool-calls ────────────────────────────────

describe('GET /api/tracing/sessions/:id/tool-calls', () => {
  it('returns tool-calls for session from large-line fixture', async () => {
    const largeLineSessionId = '7dc0e1c3-fc86-44f4-8b0b-23ecc152bfe3'
    const res = await get(`/api/tracing/sessions/${largeLineSessionId}/tool-calls`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: unknown[]; total: number } }
    expect(body.data.total).toBeGreaterThan(0)
  })

  it('filters by toolName', async () => {
    const largeLineSessionId = '7dc0e1c3-fc86-44f4-8b0b-23ecc152bfe3'
    const res = await get(`/api/tracing/sessions/${largeLineSessionId}/tool-calls?toolName=Bash`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: Array<{ toolName: string }> } }
    // If Bash calls exist, all returned must be Bash
    if (body.data.items.length > 0) {
      expect(body.data.items.every((tc) => tc.toolName === 'Bash')).toBe(true)
    }
  })
})

// ─── GET /api/tracing/sessions/:id/tasks ─────────────────────────────────────

describe('GET /api/tracing/sessions/:id/tasks', () => {
  it('returns empty tasks array for session without tasks', async () => {
    const postcompactSessionId = '8a76475a-84ca-4d54-8ee2-756eb3345a57'
    const res = await get(`/api/tracing/sessions/${postcompactSessionId}/tasks`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { success: boolean; data: unknown[] }
    expect(body.success).toBe(true)
    expect(Array.isArray(body.data)).toBe(true)
  })
})

// ─── GET /api/tracing/health ─────────────────────────────────────────────────

describe('GET /api/tracing/health', () => {
  it('returns health with tracingState populated', async () => {
    const res = await get('/api/tracing/health')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      data: {
        catchupCompletedAt: number | null
        watcherActive: boolean
        watchedActiveFiles: string[]
        cursorCount: number
        lastEventAt: number | null
      }
    }
    expect(body.data.catchupCompletedAt).not.toBeNull()
    expect(typeof body.data.watcherActive).toBe('boolean')
    expect(Array.isArray(body.data.watchedActiveFiles)).toBe(true)
    expect(typeof body.data.cursorCount).toBe('number')
    // lastEventAt should be non-null since we have tracing-derived events
    expect(body.data.lastEventAt).not.toBeNull()
  })

  it('returns defaults when tracingState is null', async () => {
    const nullApp = createApp({
      db,
      logger,
      broadcaster,
      settingsCwd: tmp,
      settingsHome: tmp,
      tracingState: null,
    })
    const res = await nullApp.request('/api/tracing/health', { headers: AUTH })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      data: { catchupCompletedAt: null; watcherActive: boolean }
    }
    expect(body.data.catchupCompletedAt).toBeNull()
    expect(body.data.watcherActive).toBe(false)
  })
})
