/**
 * Sprint 17 T17-6 — GET /api/projects/tasks integration tests (Gate 2).
 *
 * Implemented by tester after BE signals T17-1 + T17-2 complete.
 *
 * Endpoint: GET /api/projects/tasks?cwd=<path>&status=&from=&to=&limit=&offset=
 * Response: {success: true, data: {items: Task[], total: number, hasMore: boolean}}
 * Item shape: {id, sessionId, title, description, status, startedAt, completedAt, toolCallCount}
 *
 * JOIN: tasks INNER JOIN sessions ON tasks.session_id = sessions.id
 * WHERE sessions.project_path = ?  (cwd maps to sessions.project_path)
 * ORDER BY tasks.started_at DESC NULLS LAST, tasks.id DESC
 *
 * Status enum: pending | in_progress | done  (3 values ONLY — no "blocked")
 * Auth + rate-limit: opt-in via CCM_AUTH/CCM_RATE_LIMIT env (Sprint 15B-A1/A2)
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, type SseBroadcaster } from '../../src/app.js'
import { createDb, type CcmDb } from '../../src/db/index.js'
import { sessions, tasks } from '../../src/db/schema.js'
import { createLogger } from '../../src/logging.js'
import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'

// ─── Test setup ───────────────────────────────────────────────────────────────

const AUTH = { Authorization: 'Bearer test-token' }
const TEST_CWD = '/home/user/test-project'

let tmp: string
let dbHandle: ReturnType<typeof createDb>
let db: CcmDb
let app: ReturnType<typeof createApp>

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-tasks-'))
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

// ─── Seed helpers ─────────────────────────────────────────────────────────────

let seedCounter = 0

function seedSession(id: string, projectPath = TEST_CWD) {
  db.insert(sessions)
    .values({
      id,
      projectPath,
      status: 'active',
      startedAt: Date.now() - 60000,
      tokenInputTotal: 0,
      tokenOutputTotal: 0,
      costEstimate: 0,
    })
    .onConflictDoNothing()
    .run()
}

function seedTask(overrides: {
  id?: string
  sessionId?: string
  title?: string
  status?: string
  startedAt?: number | null
  completedAt?: number | null
  toolCallCount?: number
}) {
  seedCounter++
  db.insert(tasks)
    .values({
      id: overrides.id ?? `t${seedCounter}`,
      sessionId: overrides.sessionId ?? 's1',
      title: overrides.title ?? `Task ${seedCounter}`,
      description: null,
      status: overrides.status ?? 'pending',
      startedAt: overrides.startedAt ?? null,
      completedAt: overrides.completedAt ?? null,
      toolCallCount: overrides.toolCallCount ?? 0,
    })
    .run()
}

async function getJson(url: string, headers = AUTH) {
  const res = await app.request(url, { headers })
  return { res, body: (await res.json()) as Record<string, unknown> }
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('GET /api/projects/tasks', () => {
  it('returns 200 + data envelope with items + total for valid cwd', async () => {
    seedSession('s1')
    seedTask({ sessionId: 's1', title: 'Task A', status: 'pending' })
    seedTask({ sessionId: 's1', title: 'Task B', status: 'done' })

    const { res, body } = await getJson(`/api/projects/tasks?cwd=${encodeURIComponent(TEST_CWD)}`)

    expect(res.status).toBe(200)
    expect(body['success']).toBe(true)
    const data = body['data'] as { items: unknown[]; total: number; hasMore: boolean }
    expect(Array.isArray(data.items)).toBe(true)
    expect(data.items.length).toBe(2)
    expect(data.total).toBe(2)
    expect(data.hasMore).toBe(false)

    // Item shape
    const first = data.items[0] as Record<string, unknown>
    expect(first['id']).toBeDefined()
    expect(first['sessionId']).toBe('s1')
    expect(first['title']).toBeDefined()
    expect(first['status']).toBeDefined()
    expect('toolCallCount' in first).toBe(true)
    expect('startedAt' in first).toBe(true)
    expect('completedAt' in first).toBe(true)
  })

  it('filter status=in_progress only returns in_progress tasks', async () => {
    seedSession('s1')
    seedTask({ sessionId: 's1', status: 'pending' })
    seedTask({ sessionId: 's1', status: 'in_progress', title: 'Active Task 1' })
    seedTask({ sessionId: 's1', status: 'in_progress', title: 'Active Task 2' })
    seedTask({ sessionId: 's1', status: 'done' })

    const { res, body } = await getJson(
      `/api/projects/tasks?cwd=${encodeURIComponent(TEST_CWD)}&status=in_progress`,
    )

    expect(res.status).toBe(200)
    const data = body['data'] as { items: Array<{ status: string }>; total: number }
    expect(data.items.length).toBe(2)
    expect(data.total).toBe(2)
    expect(data.items.every((t) => t.status === 'in_progress')).toBe(true)
  })

  it('date range from/to filters started_at correctly (boundary cases)', async () => {
    seedSession('s1')
    const now = Date.now()
    const yesterday = now - 86400000
    const tomorrow = now + 86400000

    seedTask({ sessionId: 's1', title: 'Yesterday Task', startedAt: yesterday })
    seedTask({ sessionId: 's1', title: 'Today Task', startedAt: now })
    seedTask({ sessionId: 's1', title: 'Tomorrow Task', startedAt: tomorrow })

    // Query bracket: only the "now" task
    const fromMs = now - 1000 // 1s before now
    const toMs = now + 1000 // 1s after now

    const { res, body } = await getJson(
      `/api/projects/tasks?cwd=${encodeURIComponent(TEST_CWD)}&from=${fromMs}&to=${toMs}`,
    )

    expect(res.status).toBe(200)
    const data = body['data'] as {
      items: Array<{ title: string; startedAt: number }>
      total: number
    }
    expect(data.total).toBe(1)
    expect(data.items[0]!.title).toBe('Today Task')

    // Boundary: from exactly equals startedAt → included
    const { body: exact } = await getJson(
      `/api/projects/tasks?cwd=${encodeURIComponent(TEST_CWD)}&from=${now}&to=${now}`,
    )
    const exactData = exact['data'] as { total: number }
    expect(exactData.total).toBe(1)
  })

  it('pagination: limit/offset works, hasMore correct, total invariant', async () => {
    seedSession('s1')
    for (let i = 1; i <= 5; i++) {
      seedTask({ sessionId: 's1', title: `Task ${i}`, startedAt: Date.now() - i * 1000 })
    }

    // Page 1: limit=2, offset=0 → first 2 items, hasMore=true
    const { body: page1 } = await getJson(
      `/api/projects/tasks?cwd=${encodeURIComponent(TEST_CWD)}&limit=2&offset=0`,
    )
    const p1 = page1['data'] as { items: unknown[]; total: number; hasMore: boolean }
    expect(p1.items.length).toBe(2)
    expect(p1.total).toBe(5) // total is invariant
    expect(p1.hasMore).toBe(true)

    // Page 3: limit=2, offset=4 → 1 item, hasMore=false
    const { body: page3 } = await getJson(
      `/api/projects/tasks?cwd=${encodeURIComponent(TEST_CWD)}&limit=2&offset=4`,
    )
    const p3 = page3['data'] as { items: unknown[]; total: number; hasMore: boolean }
    expect(p3.items.length).toBe(1)
    expect(p3.total).toBe(5) // total invariant across pages
    expect(p3.hasMore).toBe(false)

    // Offset > total → empty items (not error)
    const { body: beyond } = await getJson(
      `/api/projects/tasks?cwd=${encodeURIComponent(TEST_CWD)}&limit=2&offset=100`,
    )
    const bData = beyond['data'] as { items: unknown[]; total: number; hasMore: boolean }
    expect(bData.items.length).toBe(0)
    expect(bData.total).toBe(5) // total still correct
    expect(bData.hasMore).toBe(false)
  })

  it('empty cwd returns 200 with items=[] total=0; missing cwd → 422', async () => {
    // No sessions seeded for this cwd
    const { res, body } = await getJson(
      `/api/projects/tasks?cwd=${encodeURIComponent('/no/sessions/here')}`,
    )
    expect(res.status).toBe(200)
    const data = body['data'] as { items: unknown[]; total: number; hasMore: boolean }
    expect(data.items).toHaveLength(0)
    expect(data.total).toBe(0)
    expect(data.hasMore).toBe(false)

    // Missing cwd → 422 (required field validation)
    const { res: missingCwd } = await getJson('/api/projects/tasks')
    expect(missingCwd.status).toBe(422)

    // Empty string cwd → 422 (min length 1)
    const { res: emptyCwd } = await getJson('/api/projects/tasks?cwd=')
    expect(emptyCwd.status).toBe(422)
  })

  it('perf: 1000-task synthetic fixture loads in <200ms (T17-2 index verified)', async () => {
    // Seed 1 session + 1000 tasks via batch insert
    seedSession('s-perf')
    const batch = Array.from({ length: 1000 }, (_, i) => ({
      id: `perf-t${i}`,
      sessionId: 's-perf',
      title: `Perf Task ${i}`,
      description: null,
      status: i % 3 === 0 ? 'pending' : i % 3 === 1 ? 'in_progress' : 'done',
      startedAt: Date.now() - i * 1000,
      completedAt: null,
      toolCallCount: i % 10,
    }))
    // Batch in chunks of 100 to avoid parameter limit
    for (let c = 0; c < batch.length; c += 100) {
      db.insert(tasks)
        .values(batch.slice(c, c + 100))
        .run()
    }

    const t0 = performance.now()
    const { res, body } = await getJson(
      `/api/projects/tasks?cwd=${encodeURIComponent(TEST_CWD)}&limit=50`,
    )
    const elapsedMs = performance.now() - t0

    expect(res.status).toBe(200)
    const data = body['data'] as { total: number }
    expect(data.total).toBe(1000)
    console.log(`  [T17-6 perf] 1000 tasks: ${elapsedMs.toFixed(1)}ms (gate: <200ms)`)
    expect(elapsedMs, `Perf: ${elapsedMs.toFixed(1)}ms > 200ms gate`).toBeLessThan(200)
  })

  it('perf: 1000-task synthetic fixture with status filter loads in <200ms', async () => {
    seedSession('s-perf2')
    const batch = Array.from({ length: 1000 }, (_, i) => ({
      id: `perfB-t${i}`,
      sessionId: 's-perf2',
      title: `Perf Task B${i}`,
      description: null,
      status: i % 3 === 0 ? 'pending' : i % 3 === 1 ? 'in_progress' : 'done',
      startedAt: Date.now() - i * 1000,
      completedAt: null,
      toolCallCount: 0,
    }))
    for (let c = 0; c < batch.length; c += 100) {
      db.insert(tasks)
        .values(batch.slice(c, c + 100))
        .run()
    }
    const t0 = performance.now()
    const { res, body } = await getJson(
      `/api/projects/tasks?cwd=${encodeURIComponent(TEST_CWD)}&status=in_progress&limit=50`,
    )
    const elapsed = performance.now() - t0
    expect(res.status).toBe(200)
    const data = body['data'] as { total: number }
    expect(data.total).toBeGreaterThan(0)
    console.log(`  [T17-6 perf-B] 1000 tasks+status: ${elapsed.toFixed(1)}ms`)
    expect(elapsed).toBeLessThan(200)
  })

  it('auth+rate-limit opt-in: default open, CCM_AUTH=required → 401 without token', async () => {
    seedSession('s1')
    seedTask({ sessionId: 's1' })

    // Default (auth OFF): accessible without Authorization header
    const { res: noAuth } = await getJson(
      `/api/projects/tasks?cwd=${encodeURIComponent(TEST_CWD)}`,
      {}, // no auth header
    )
    expect(noAuth.status).toBe(200)

    // CCM_AUTH=required: 401 without token
    process.env['CCM_AUTH'] = 'required'
    try {
      const { res: authRequired } = await getJson(
        `/api/projects/tasks?cwd=${encodeURIComponent(TEST_CWD)}`,
        {}, // no auth header
      )
      expect(authRequired.status).toBe(401)

      // With valid token → 200
      const { res: withAuth } = await getJson(
        `/api/projects/tasks?cwd=${encodeURIComponent(TEST_CWD)}`,
        AUTH,
      )
      expect(withAuth.status).toBe(200)
    } finally {
      delete process.env['CCM_AUTH']
    }
  })
})

// ─── GET /api/projects/cwds (T17-debt-2) ──────────────────────────────────────

describe('GET /api/projects/cwds', () => {
  it('returns distinct cwds with task counts, sorted by taskCount DESC', async () => {
    // Seed 2 projects: one with 3 tasks, one with 1 task
    seedSession('cwds-s1', '/home/user/project-a')
    seedSession('cwds-s2', '/home/user/project-b')
    for (let i = 0; i < 3; i++) {
      seedTask({ sessionId: 'cwds-s1', title: `A-task-${i}` })
    }
    seedTask({ sessionId: 'cwds-s2', title: 'B-task-0' })

    const { res, body } = await getJson('/api/projects/cwds')
    expect(res.status).toBe(200)
    expect(body['success']).toBe(true)

    const data = body['data'] as {
      items: Array<{ cwd: string; taskCount: number; lastActivity: unknown }>
    }
    expect(Array.isArray(data.items)).toBe(true)

    const projA = data.items.find((i) => i.cwd === '/home/user/project-a')
    const projB = data.items.find((i) => i.cwd === '/home/user/project-b')
    expect(projA, 'project-a must be in results').toBeDefined()
    expect(projB, 'project-b must be in results').toBeDefined()
    expect(projA!.taskCount).toBe(3)
    expect(projB!.taskCount).toBe(1)

    // Sorted by taskCount DESC: project-a (3) should come before project-b (1)
    const idxA = data.items.findIndex((i) => i.cwd === '/home/user/project-a')
    const idxB = data.items.findIndex((i) => i.cwd === '/home/user/project-b')
    expect(idxA).toBeLessThan(idxB)

    // Each item has lastActivity field (null if no startedAt on tasks)
    expect('lastActivity' in projA!).toBe(true)
  })

  it('excludes sessions with NULL project_path', async () => {
    // Session with NULL projectPath — should NOT appear in cwds
    db.insert(sessions)
      .values({
        id: 'null-path-session',
        projectPath: null,
        status: 'active',
        startedAt: Date.now() - 60000,
        tokenInputTotal: 0,
        tokenOutputTotal: 0,
        costEstimate: 0,
      })
      .run()
    seedTask({ sessionId: 'null-path-session', title: 'Orphan task' })

    // Session with real cwd — SHOULD appear
    seedSession('real-session', '/home/user/real-project')
    seedTask({ sessionId: 'real-session', title: 'Real task' })

    const { res, body } = await getJson('/api/projects/cwds')
    expect(res.status).toBe(200)
    const data = body['data'] as { items: Array<{ cwd: string }> }

    // null-path session must NOT appear
    const nullEntry = data.items.find((i) => i.cwd === null)
    expect(nullEntry, 'NULL cwd must not be in results').toBeUndefined()

    // real project must appear
    const realEntry = data.items.find((i) => i.cwd === '/home/user/real-project')
    expect(realEntry, 'real-project must be in results').toBeDefined()
  })
})
