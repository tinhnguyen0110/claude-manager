/**
 * Sprint 52A T52A-18 — Pre-scaffold: GET /api/tracing/sessions new query params.
 *
 * Pre-scaffolded by tester (Gate 0, 2026-05-06). BE implements T52A-7 + T52A-8.
 *
 * New params being added to GET /api/tracing/sessions:
 *   search?       — substring match across id, projectPath, gitBranch
 *   errorsOnly?   — only sessions that have ≥1 tool_call with status='error'
 *   sinceMs?      — filter sessions with startedAt >= sinceMs
 *   untilMs?      — filter sessions with startedAt < untilMs
 *   sortBy?       — 'startedAt' | 'costEstimate' | 'duration' | 'errors'
 *   sortDir?      — 'asc' | 'desc'
 *
 * New response field per session item:
 *   errorCount    — count of tool_calls with status='error' for that session
 *
 * All tests use :memory: SQLite seeded inline (real-fixture rule: no synthetic curl).
 * Tests fail until BE ships T52A-7+T52A-8. That is expected — this is shift-left.
 *
 * NOTE: The FE uses /api/tracing/sessions, NOT /api/sessions.
 * BE must extend the route in packages/server/src/tracing/routes.ts.
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, type SseBroadcaster } from '../../src/app.js'
import { createDb, type CcmDb } from '../../src/db/index.js'
import { createLogger } from '../../src/logging.js'
import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'
import { sessions, toolCalls } from '../../src/db/schema.js'

const AUTH = { Authorization: 'Bearer test-token' }

let tmp: string
let dbHandle: ReturnType<typeof createDb>
let db: CcmDb
let app: ReturnType<typeof createApp>

// ─── Seed helpers ─────────────────────────────────────────────────────────────

function seedSession(
  id: string,
  opts: {
    projectPath?: string
    gitBranch?: string
    startedAt?: number
    endedAt?: number
    cost?: number
    status?: string
  } = {},
) {
  const startedAt = opts.startedAt ?? Date.now() - 1000
  db.insert(sessions)
    .values({
      id,
      projectPath: opts.projectPath ?? '/home/dev/project-alpha',
      gitBranch: opts.gitBranch ?? 'main',
      status: opts.status ?? 'ended',
      startedAt,
      endedAt: opts.endedAt ?? startedAt + 5_000,
      tokenInputTotal: 1000,
      tokenOutputTotal: 200,
      costEstimate: opts.cost ?? 0.01,
    })
    .onConflictDoNothing()
    .run()
}

function seedErrorToolCall(sessionId: string) {
  db.insert(toolCalls)
    .values({
      id: `tc_err_${sessionId}_${Math.random()}`,
      sessionId,
      toolName: 'Bash',
      status: 'error',
      createdAt: Date.now() - 500,
    })
    .onConflictDoNothing()
    .run()
}

function seedSuccessToolCall(sessionId: string) {
  db.insert(toolCalls)
    .values({
      id: `tc_ok_${sessionId}_${Math.random()}`,
      sessionId,
      toolName: 'Read',
      status: 'success',
      createdAt: Date.now() - 400,
    })
    .onConflictDoNothing()
    .run()
}

// ─── Test lifecycle ───────────────────────────────────────────────────────────

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-sessions-query-'))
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

async function req(path: string) {
  return app.request(path, { method: 'GET', headers: AUTH })
}

type SessionItem = {
  id: string
  projectPath?: string
  gitBranch?: string
  costEstimate?: number
  startedAt?: number
  endedAt?: number
  errorCount?: number
}

// ─── Sprint 52A new params: search ───────────────────────────────────────────

describe('GET /api/tracing/sessions — ?search=', () => {
  it('returns all sessions when search is empty', async () => {
    seedSession('s-alpha', { projectPath: '/home/dev/alpha' })
    seedSession('s-beta', { projectPath: '/home/dev/beta' })

    const res = await req('/api/tracing/sessions?search=')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[]; total: number } }
    expect(body.data.items.length).toBeGreaterThanOrEqual(2)
  })

  it('filters by session id substring', async () => {
    seedSession('sess-unique-xyz', { projectPath: '/home/dev/project' })
    seedSession('sess-other-abc', { projectPath: '/home/dev/project' })

    const res = await req('/api/tracing/sessions?search=unique-xyz')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const ids = body.data.items.map((s) => s.id)
    expect(ids).toContain('sess-unique-xyz')
    expect(ids).not.toContain('sess-other-abc')
  })

  it('filters by projectPath substring (case-insensitive)', async () => {
    seedSession('s-match', { projectPath: '/home/dev/ClaudeManager' })
    seedSession('s-nomatch', { projectPath: '/home/dev/OtherProject' })

    const res = await req('/api/tracing/sessions?search=claudemanager')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const ids = body.data.items.map((s) => s.id)
    expect(ids).toContain('s-match')
    expect(ids).not.toContain('s-nomatch')
  })

  it('filters by gitBranch substring', async () => {
    seedSession('s-feature', { gitBranch: 'feature/sprint-52' })
    seedSession('s-main', { gitBranch: 'main' })

    const res = await req('/api/tracing/sessions?search=sprint-52')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const ids = body.data.items.map((s) => s.id)
    expect(ids).toContain('s-feature')
    expect(ids).not.toContain('s-main')
  })

  it('returns empty items when search matches nothing', async () => {
    seedSession('s-alpha', { projectPath: '/home/dev/alpha' })

    const res = await req('/api/tracing/sessions?search=zzz-no-match-ever-xyz')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[]; total: number } }
    expect(body.data.items).toHaveLength(0)
    expect(body.data.total).toBe(0)
  })
})

// ─── Sprint 52A new params: errorsOnly ───────────────────────────────────────

describe('GET /api/tracing/sessions — ?errorsOnly=true', () => {
  it('returns only sessions with ≥1 error tool_call', async () => {
    seedSession('s-with-error')
    seedSession('s-clean')
    seedErrorToolCall('s-with-error')
    seedSuccessToolCall('s-clean')

    const res = await req('/api/tracing/sessions?errorsOnly=true')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const ids = body.data.items.map((s) => s.id)
    expect(ids).toContain('s-with-error')
    expect(ids).not.toContain('s-clean')
  })

  it('returns all sessions when errorsOnly=false (or absent)', async () => {
    seedSession('s-with-error')
    seedSession('s-clean')
    seedErrorToolCall('s-with-error')

    const res = await req('/api/tracing/sessions?errorsOnly=false')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    expect(body.data.items.length).toBeGreaterThanOrEqual(2)
  })

  it('returns empty when errorsOnly=true and no sessions have errors', async () => {
    seedSession('s-clean-1')
    seedSession('s-clean-2')
    seedSuccessToolCall('s-clean-1')
    seedSuccessToolCall('s-clean-2')

    const res = await req('/api/tracing/sessions?errorsOnly=true')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[]; total: number } }
    expect(body.data.items).toHaveLength(0)
    expect(body.data.total).toBe(0)
  })

  it('session with multiple errors still appears exactly once', async () => {
    seedSession('s-multi-err')
    seedErrorToolCall('s-multi-err')
    seedErrorToolCall('s-multi-err')
    seedErrorToolCall('s-multi-err')

    const res = await req('/api/tracing/sessions?errorsOnly=true')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const matchingIds = body.data.items.filter((s) => s.id === 's-multi-err')
    expect(matchingIds).toHaveLength(1) // deduplicated, not 3
  })
})

// ─── Sprint 52A new params: sinceMs / untilMs ────────────────────────────────

describe('GET /api/tracing/sessions — ?sinceMs=&untilMs=', () => {
  it('sinceMs filters out sessions starting before the window', async () => {
    const now = Date.now()
    const DAY = 86_400_000
    seedSession('s-old', { startedAt: now - 3 * DAY })
    seedSession('s-recent', { startedAt: now - 1 * DAY })

    const sinceMs = now - 2 * DAY
    const res = await req(`/api/tracing/sessions?sinceMs=${sinceMs}`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const ids = body.data.items.map((s) => s.id)
    expect(ids).toContain('s-recent')
    expect(ids).not.toContain('s-old')
  })

  it('untilMs filters out sessions starting after the window', async () => {
    const now = Date.now()
    const DAY = 86_400_000
    seedSession('s-in-window', { startedAt: now - 2 * DAY })
    seedSession('s-too-new', { startedAt: now - 1000 })

    const untilMs = now - 1 * DAY
    const res = await req(`/api/tracing/sessions?untilMs=${untilMs}`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const ids = body.data.items.map((s) => s.id)
    expect(ids).toContain('s-in-window')
    expect(ids).not.toContain('s-too-new')
  })

  it('sinceMs + untilMs together define a closed window', async () => {
    const now = Date.now()
    const HOUR = 3_600_000
    seedSession('s-before', { startedAt: now - 4 * HOUR })
    seedSession('s-inside', { startedAt: now - 2 * HOUR })
    seedSession('s-after', { startedAt: now - 500 })

    const sinceMs = now - 3 * HOUR
    const untilMs = now - 1 * HOUR

    const res = await req(`/api/tracing/sessions?sinceMs=${sinceMs}&untilMs=${untilMs}`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const ids = body.data.items.map((s) => s.id)
    expect(ids).toContain('s-inside')
    expect(ids).not.toContain('s-before')
    expect(ids).not.toContain('s-after')
  })

  it('empty window (untilMs < sinceMs or future sinceMs) returns empty list', async () => {
    seedSession('s-any')
    const futureMs = Date.now() + 86_400_000

    const res = await req(`/api/tracing/sessions?sinceMs=${futureMs}`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[]; total: number } }
    expect(body.data.items).toHaveLength(0)
    expect(body.data.total).toBe(0)
  })
})

// ─── Sprint 52A new params: sortBy + sortDir ─────────────────────────────────

describe('GET /api/tracing/sessions — ?sortBy=&sortDir=', () => {
  it('sortBy=costEstimate sortDir=desc orders most expensive first', async () => {
    const now = Date.now()
    seedSession('s-cheap', { startedAt: now - 3000, cost: 0.1 })
    seedSession('s-mid', { startedAt: now - 2000, cost: 1.5 })
    seedSession('s-expensive', { startedAt: now - 1000, cost: 5.0 })

    const res = await req('/api/tracing/sessions?sortBy=costEstimate&sortDir=desc')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const ids = body.data.items.map((s) => s.id)
    const expIdx = ids.indexOf('s-expensive')
    const midIdx = ids.indexOf('s-mid')
    const cheapIdx = ids.indexOf('s-cheap')
    expect(expIdx).toBeLessThan(midIdx)
    expect(midIdx).toBeLessThan(cheapIdx)
  })

  it('sortBy=costEstimate sortDir=asc orders cheapest first', async () => {
    const now = Date.now()
    seedSession('s-cheap', { startedAt: now - 3000, cost: 0.05 })
    seedSession('s-expensive', { startedAt: now - 1000, cost: 9.99 })

    const res = await req('/api/tracing/sessions?sortBy=costEstimate&sortDir=asc')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const ids = body.data.items.map((s) => s.id)
    expect(ids.indexOf('s-cheap')).toBeLessThan(ids.indexOf('s-expensive'))
  })

  it('sortBy=duration sortDir=desc orders longest-running first', async () => {
    const now = Date.now()
    // duration = endedAt - startedAt
    seedSession('s-long', { startedAt: now - 10_000, endedAt: now - 10_000 + 9_000 }) // 9s
    seedSession('s-short', { startedAt: now - 5_000, endedAt: now - 5_000 + 1_000 }) // 1s

    const res = await req('/api/tracing/sessions?sortBy=duration&sortDir=desc')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const ids = body.data.items.map((s) => s.id)
    expect(ids.indexOf('s-long')).toBeLessThan(ids.indexOf('s-short'))
  })

  it('default sort (no sortBy) is startedAt desc — most recent first', async () => {
    const now = Date.now()
    seedSession('s-older', { startedAt: now - 10_000 })
    seedSession('s-newer', { startedAt: now - 1_000 })

    const res = await req('/api/tracing/sessions')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const ids = body.data.items.map((s) => s.id)
    expect(ids.indexOf('s-newer')).toBeLessThan(ids.indexOf('s-older'))
  })

  it.todo(
    'sortBy=errors sortDir=desc orders most errors first (BE to implement per-session error count sort)',
  )
})

// ─── Sprint 52A new response field: errorCount ───────────────────────────────

describe('GET /api/tracing/sessions — errorCount field per session', () => {
  it('errorCount is 0 for session with no error tool_calls', async () => {
    seedSession('s-no-errors')
    seedSuccessToolCall('s-no-errors')
    seedSuccessToolCall('s-no-errors')

    const res = await req('/api/tracing/sessions')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const session = body.data.items.find((s) => s.id === 's-no-errors')
    expect(session).toBeDefined()
    expect(typeof session!.errorCount).toBe('number')
    expect(session!.errorCount).toBe(0)
  })

  it('errorCount matches number of error tool_calls for that session', async () => {
    seedSession('s-has-errors')
    seedErrorToolCall('s-has-errors')
    seedErrorToolCall('s-has-errors')
    seedSuccessToolCall('s-has-errors') // success should not count

    const res = await req('/api/tracing/sessions')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const session = body.data.items.find((s) => s.id === 's-has-errors')
    expect(session).toBeDefined()
    expect(session!.errorCount).toBe(2)
  })

  it('errorCount is isolated per-session — errors from other sessions do not bleed', async () => {
    seedSession('s-clean')
    seedSession('s-dirty')
    seedSuccessToolCall('s-clean')
    seedErrorToolCall('s-dirty')
    seedErrorToolCall('s-dirty')

    const res = await req('/api/tracing/sessions')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const clean = body.data.items.find((s) => s.id === 's-clean')
    const dirty = body.data.items.find((s) => s.id === 's-dirty')
    expect(clean?.errorCount).toBe(0)
    expect(dirty?.errorCount).toBe(2)
  })

  it('errorCount is present even when session has no tool_calls at all', async () => {
    seedSession('s-empty')
    // No tool_calls seeded for this session

    const res = await req('/api/tracing/sessions')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const session = body.data.items.find((s) => s.id === 's-empty')
    expect(session).toBeDefined()
    // errorCount should be 0 (not undefined, not null)
    expect(typeof session!.errorCount).toBe('number')
    expect(session!.errorCount).toBe(0)
  })
})

// ─── Combined filters ─────────────────────────────────────────────────────────

describe('GET /api/tracing/sessions — combined params', () => {
  it('search + errorsOnly=true returns only matching + error-having sessions', async () => {
    seedSession('s-match-error', { projectPath: '/home/dev/myproject' })
    seedSession('s-match-clean', { projectPath: '/home/dev/myproject' })
    seedSession('s-nomatch-error', { projectPath: '/home/dev/other' })
    seedErrorToolCall('s-match-error')
    seedSuccessToolCall('s-match-clean')
    seedErrorToolCall('s-nomatch-error')

    const res = await req(`/api/tracing/sessions?search=myproject&errorsOnly=true`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { items: SessionItem[] } }
    const ids = body.data.items.map((s) => s.id)
    expect(ids).toContain('s-match-error')
    expect(ids).not.toContain('s-match-clean') // clean — excluded by errorsOnly
    expect(ids).not.toContain('s-nomatch-error') // nomatch — excluded by search
  })
})
