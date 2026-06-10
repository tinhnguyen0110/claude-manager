/**
 * Integration tests for /api/tracing/sessions/:id/plans (Sprint 8E T8E-2).
 *
 * Real-fixture rule: uses todowrite-tool-use.jsonl (4 TodoWrite entries, 7 todos each)
 * to verify the plans extractor against actual Claude Code transcript data.
 *
 * Performance gate: plans endpoint must respond <200ms for fixture transcript.
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, copyFileSync, mkdirSync } from 'node:fs'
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

// Fixture-specific session IDs (basename of fixture file)
const TODO_SESSION_ID = 'bc2c0eb1-18c9-4e11-b452-e17734224845'

let dbHandle: ReturnType<typeof createDb>
let db: CcmDb
let logger: CcmLogger
let disposeLogger: () => void
let broadcaster: SseBroadcaster
let app: ReturnType<typeof createApp>
let tmp: string
let projectsDir: string

beforeEach(async () => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-plans-'))
  projectsDir = mkdtempSync(join(tmpdir(), 'ccm-plans-projects-'))

  dbHandle = createDb(':memory:')
  db = dbHandle.db
  const made = createLogger({ inMemory: true, level: 'silent' })
  logger = made.logger
  disposeLogger = made.dispose
  broadcaster = { publish: () => undefined }

  // Copy todowrite fixture to projects dir with correct session ID as filename
  copyFileSync(
    join(FIXTURES, 'todowrite-tool-use.jsonl'),
    join(projectsDir, `${TODO_SESSION_ID}.jsonl`),
  )

  // Populate DB via cold-start catchup
  await coldStartCatchup({
    rootDir: projectsDir,
    db,
    parser: parseIncremental,
    router: routeLine,
    logger: pino({ level: 'silent' }),
  })

  app = createApp({ db, logger, broadcaster, settingsCwd: tmp, settingsHome: tmp })
})

afterEach(() => {
  disposeLogger()
  dbHandle.close()
  rmSync(tmp, { recursive: true, force: true })
  rmSync(projectsDir, { recursive: true, force: true })
})

async function get(path: string, headers = AUTH) {
  return app.request(path, { headers })
}

// ─── Plans endpoint ───────────────────────────────────────────────────────────

describe('GET /api/tracing/sessions/:id/plans', () => {
  // Sprint 15B T15B-A1: auth opt-in — set required for this test
  beforeEach(() => {
    process.env['CCM_AUTH'] = 'required'
  })
  afterEach(() => {
    delete process.env['CCM_AUTH']
  })

  it('returns 401 without auth', async () => {
    const res = await get(`/api/tracing/sessions/${TODO_SESSION_ID}/plans`, {})
    expect(res.status).toBe(401)
  })

  it('returns 404 for unknown session', async () => {
    const res = await get('/api/tracing/sessions/no-such-session/plans')
    expect(res.status).toBe(404)
  })

  it('returns plans array from TodoWrite real fixture', async () => {
    const res = await get(`/api/tracing/sessions/${TODO_SESSION_ID}/plans`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: Array<{
        id: string
        sessionId: string
        source: string
        blocks: unknown[]
      }>
    }
    expect(body.success).toBe(true)
    expect(Array.isArray(body.data)).toBe(true)
    // Fixture has 4 TodoWrite calls
    expect(body.data.length).toBe(4)
  })

  it('each plan has id, sessionId, source=TodoWrite, blocks', async () => {
    const res = await get(`/api/tracing/sessions/${TODO_SESSION_ID}/plans`)
    const body = (await res.json()) as {
      data: Array<{
        id: string
        sessionId: string
        source: string
        createdAt: number
        blocks: unknown[]
      }>
    }
    const plan = body.data[0]!
    expect(plan.id).toMatch(`plan_${TODO_SESSION_ID}_`)
    expect(plan.sessionId).toBe(TODO_SESSION_ID)
    expect(plan.source).toBe('TodoWrite')
    expect(typeof plan.createdAt).toBe('number')
    expect(Array.isArray(plan.blocks)).toBe(true)
  })

  it('each plan has 7 blocks (fixture has 7 todos per TodoWrite)', async () => {
    const res = await get(`/api/tracing/sessions/${TODO_SESSION_ID}/plans`)
    const body = (await res.json()) as {
      data: Array<{
        blocks: Array<{
          type: string
          content: string
          status: string
        }>
      }>
    }
    expect(body.data[0]!.blocks).toHaveLength(7)
    // Verify block shape
    const block = body.data[0]!.blocks[0]!
    expect(block.type).toBe('todo')
    expect(typeof block.content).toBe('string')
    expect(['pending', 'in_progress', 'completed']).toContain(block.status)
  })

  it('returns empty array when session has no TodoWrite entries', async () => {
    // Use a session that has no TodoWrite (postcompact fixture)
    const noTodoSessionId = '8a76475a-84ca-4d54-8ee2-756eb3345a57'
    // Copy that fixture
    copyFileSync(
      join(FIXTURES, 'postcompact-boundary.jsonl'),
      join(projectsDir, `${noTodoSessionId}.jsonl`),
    )
    await coldStartCatchup({
      rootDir: projectsDir,
      db,
      parser: parseIncremental,
      router: routeLine,
      logger: pino({ level: 'silent' }),
    })
    const newApp = createApp({ db, logger, broadcaster, settingsCwd: tmp, settingsHome: tmp })
    const res = await newApp.request(`/api/tracing/sessions/${noTodoSessionId}/plans`, {
      headers: AUTH,
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: unknown[] }
    expect(Array.isArray(body.data)).toBe(true)
    // postcompact fixture has no TodoWrite → empty
    expect(body.data).toHaveLength(0)
  })

  it('returns empty array when session has no associated transcript (no cursor)', async () => {
    // Insert a session manually with no associated cursor/transcript
    const { sessions } = await import('../../src/db/schema.js')
    db.insert(sessions)
      .values({
        id: 'orphan-session',
        status: 'active',
        startedAt: Date.now(),
      })
      .onConflictDoNothing()
      .run()

    const res = await get('/api/tracing/sessions/orphan-session/plans')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: unknown[] }
    expect(body.data).toHaveLength(0)
  })
})

// ─── Performance gate: <200ms for fixture transcript ─────────────────────────

describe('GET /api/tracing/sessions/:id/plans — performance', () => {
  it('responds in <200ms for todowrite fixture (45 lines, 4 plans)', async () => {
    const start = performance.now()
    const res = await get(`/api/tracing/sessions/${TODO_SESSION_ID}/plans`)
    const elapsed = performance.now() - start

    expect(res.status).toBe(200)
    console.log(`Plans endpoint latency: ${Math.round(elapsed)}ms`)
    // Gate: <200ms for 45-line transcript
    expect(elapsed).toBeLessThan(200)
  })
})
