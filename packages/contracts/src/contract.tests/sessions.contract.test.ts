/**
 * Contract tests — Session REST endpoints + nested resources
 *
 * Covered in this file:
 *   GET  /api/sessions         — paginated list
 *   GET  /api/sessions/:id     — detail + 404
 *   GET  /api/sessions/:id/tasks
 *   GET  /api/sessions/:id/plans
 *   GET  /api/sessions/:id/tool-calls
 *   GET  /api/sessions/:id/timeline
 *
 * Sessions are created by hook receivers (POST /hooks/session-start),
 * not by a REST POST — there is no POST /api/sessions.
 *
 * Prism --seed 42 → deterministic success: true for all GETs.
 */

import { describe, it, beforeAll, afterAll, expect } from 'vitest'
import {
  bootMockServer,
  teardownMockServer,
  mockFetch,
  mockPost,
  expectSuccessEnvelope,
  expectStatusCodes,
  MOCK_BASE_URL,
} from './_helpers.js'

// Session created in beforeAll; used by all :id tests.
// Against Prism: hook call returns mock data, any ID is accepted by session GET.
// Against real server: hook creates DB row, ID must exist for GET to return 200.
let testSessionId: string

beforeAll(async () => {
  await bootMockServer()
  // Seed a session so /api/sessions/:id returns 200 on the real server.
  testSessionId = `contract-sess-${Date.now()}`
  await mockPost('/hooks/session-start', {
    sessionId: testSessionId,
    logLevel: 'standard',
    atMs: Date.now(),
  })
})
afterAll(teardownMockServer)

// ─── GET /api/sessions ───────────────────────────────────────────────────────

describe('GET /api/sessions', () => {
  it('returns 200 + success envelope with {items, total} data shape', async () => {
    const res = await mockFetch('/api/sessions')
    const body = await expectSuccessEnvelope(res, 200)
    const data = body.data as { items: unknown[]; total: number }
    expect(Array.isArray(data.items)).toBe(true)
    expect(typeof data.total).toBe('number')
    expect(data.total).toBeGreaterThanOrEqual(0)
  })

  it('requires auth — unauthenticated returns 401 or 403 error status', async () => {
    const res = await fetch(`${MOCK_BASE_URL}/api/sessions`)
    expectStatusCodes(res, [401, 403])
  })

  it.todo('supports ?status= filter (active/ended/compacted per SessionStatus enum)')
  it.todo('supports ?limit= (1-500, default 50) and ?offset= pagination')
  it.todo('rejects invalid limit (> 500) → 422 error envelope')
})

// ─── GET /api/sessions/:id ───────────────────────────────────────────────────

describe('GET /api/sessions/:id', () => {
  it('returns 200 + success envelope with Session record for a known-format id', async () => {
    const res = await mockFetch(`/api/sessions/${testSessionId}`)
    const body = await expectSuccessEnvelope(res, 200)
    const data = body.data as {
      id: string
      status: string
      logLevel: string
      startedAt: number
      tokenInputTotal: number
      tokenOutputTotal: number
    }
    // All required Session fields must be present
    expect(typeof data.id).toBe('string')
    expect(['active', 'ended', 'compacted']).toContain(data.status)
    expect(['minimal', 'standard', 'full']).toContain(data.logLevel)
    expect(typeof data.startedAt).toBe('number')
    expect(typeof data.tokenInputTotal).toBe('number')
    expect(typeof data.tokenOutputTotal).toBe('number')
  })

  it.todo('returns 404 error envelope for unknown session id')
})

// ─── GET /api/sessions/:id/tasks ─────────────────────────────────────────────

describe('GET /api/sessions/:id/tasks', () => {
  it('returns 200 + success envelope with array of tasks', async () => {
    const res = await mockFetch(`/api/sessions/${testSessionId}/tasks`)
    const body = await expectSuccessEnvelope(res, 200)
    expect(Array.isArray(body.data)).toBe(true)
  })

  it.todo('returns 404 when parent session id is unknown')
  it.todo('task record includes: id, sessionId, status, toolCallCount')
})

// ─── GET /api/sessions/:id/plans ─────────────────────────────────────────────

describe('GET /api/sessions/:id/plans', () => {
  it('returns 200 + success envelope with array of plans', async () => {
    const res = await mockFetch(`/api/sessions/${testSessionId}/plans`)
    const body = await expectSuccessEnvelope(res, 200)
    expect(Array.isArray(body.data)).toBe(true)
  })

  it.todo('plan record includes: id, sessionId, content, version, createdAt')
})

// ─── GET /api/sessions/:id/tool-calls ────────────────────────────────────────

describe('GET /api/sessions/:id/tool-calls', () => {
  it('returns 200 + success envelope with {items, total} shape', async () => {
    const res = await mockFetch(`/api/sessions/${testSessionId}/tool-calls`)
    const body = await expectSuccessEnvelope(res, 200)
    const data = body.data as { items: unknown[]; total: number }
    expect(Array.isArray(data.items)).toBe(true)
    expect(typeof data.total).toBe('number')
  })

  it.todo('supports ?toolName= and ?status= filters')
})

// ─── GET /api/sessions/:id/timeline ──────────────────────────────────────────

describe('GET /api/sessions/:id/timeline', () => {
  it('returns 200 + success envelope with array of TimelineEntry objects', async () => {
    const res = await mockFetch(`/api/sessions/${testSessionId}/timeline`)
    const body = await expectSuccessEnvelope(res, 200)
    expect(Array.isArray(body.data)).toBe(true)
    // Each entry must have kind + atMs
    const entries = body.data as Array<{ kind: string; atMs: number }>
    for (const entry of entries) {
      expect([
        'event',
        'tool_call',
        'task_transition',
        'plan_version',
        'deviation',
        'concern',
      ]).toContain(entry.kind)
      expect(typeof entry.atMs).toBe('number')
    }
  })

  it.todo('supports ?sinceMs= and ?untilMs= epoch-ms range filters')
  it.todo('entries are ordered by atMs ASC')
})
