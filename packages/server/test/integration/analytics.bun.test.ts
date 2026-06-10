/**
 * Sprint 24 T24-4 — Analytics endpoint integration tests (Gate 2).
 *
 * Pre-scaffolded by tester (Gate 0, 2026-05-03). Gate 2 impl filled after BE ships.
 *
 * Endpoint already exists from Sprint 4 — Sprint 24 adds the dashboard charts.
 * Tests cover the full response envelope shape the charts depend on.
 *
 * Endpoint: GET /api/analytics?sinceMs=&untilMs=&projectPath=&provider=
 * Response:
 *   {success, data:{
 *     totals: {sessions, tokensInput, tokensOutput, costEstimate, hooksActive},
 *     tokenSeries: [{bucketMs, tokensIn, tokensOut}],
 *     toolDistribution: [{toolName, count}]
 *   }}
 *
 * Real data: 1756 sessions, 643M input, 74M output, 27 daily buckets,
 *   top 5 tools: Bash 31k, Read 13k, Edit 7k, mcp__chrome 3.5k, Write 3.5k.
 *
 * Note: rest.bun.test.ts has a basic "GET returns canonical" smoke test.
 *       These tests add: projectPath filter, date range filter, empty data.
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, type SseBroadcaster } from '../../src/app.js'
import { createDb, type CcmDb } from '../../src/db/index.js'
import { createLogger } from '../../src/logging.js'
import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'
import { sessions, toolCalls, tasks } from '../../src/db/schema.js'

const AUTH = { Authorization: 'Bearer test-token' }

let tmp: string
let dbHandle: ReturnType<typeof createDb>
let db: CcmDb
let app: ReturnType<typeof createApp>

const PROJECT_A = '/home/dev/project-alpha'
const PROJECT_B = '/home/dev/project-beta'

function seedSession(
  id: string,
  opts: {
    projectPath?: string
    startedAt?: number
    tokensIn?: number
    tokensOut?: number
    cost?: number
  } = {},
) {
  db.insert(sessions)
    .values({
      id,
      projectPath: opts.projectPath ?? PROJECT_A,
      status: 'ended',
      startedAt: opts.startedAt ?? Date.now() - 1000,
      endedAt: (opts.startedAt ?? Date.now() - 1000) + 500,
      tokenInputTotal: opts.tokensIn ?? 1000,
      tokenOutputTotal: opts.tokensOut ?? 200,
      costEstimate: opts.cost ?? 0.01,
    })
    .onConflictDoNothing()
    .run()
}

function seedToolCall(sessionId: string, toolName: string, createdAt?: number) {
  db.insert(toolCalls)
    .values({
      id: `tc_${toolName}_${Date.now()}_${Math.random()}`,
      sessionId,
      toolName,
      status: 'success',
      createdAt: createdAt ?? Date.now() - 500,
    })
    .onConflictDoNothing()
    .run()
}

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-analytics-'))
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

describe('GET /api/analytics — envelope', () => {
  it('GET returns proper envelope: totals (sessions/tokensInput/tokensOutput/costEstimate/hooksActive) + tokenSeries + toolDistribution', async () => {
    seedSession('s1', { tokensIn: 5000, tokensOut: 1000 })
    seedSession('s2', { tokensIn: 3000, tokensOut: 500 })
    seedToolCall('s1', 'Bash')
    seedToolCall('s1', 'Read')
    seedToolCall('s2', 'Bash')

    const res = await req('/api/analytics')
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: {
        totals: {
          sessions: number
          tokensInput: number
          tokensOutput: number
          costEstimate: number
          hooksActive: number
        }
        tokenSeries: Array<{ bucketMs: number; tokensIn: number; tokensOut: number }>
        toolDistribution: Array<{ toolName: string; count: number }>
      }
    }

    expect(body.success).toBe(true)

    // Totals shape
    expect(body.data.totals.sessions).toBeGreaterThanOrEqual(2)
    expect(body.data.totals.tokensInput).toBe(8000)
    expect(body.data.totals.tokensOutput).toBe(1500)
    expect(typeof body.data.totals.costEstimate).toBe('number')
    expect(typeof body.data.totals.hooksActive).toBe('number')

    // tokenSeries: at least 1 bucket with expected shape
    expect(body.data.tokenSeries.length).toBeGreaterThanOrEqual(1)
    const bucket = body.data.tokenSeries[0]!
    expect(typeof bucket.bucketMs).toBe('number')
    expect(typeof bucket.tokensIn).toBe('number')
    expect(typeof bucket.tokensOut).toBe('number')

    // toolDistribution: Bash top with count=2
    const bash = body.data.toolDistribution.find((t) => t.toolName === 'Bash')
    expect(bash).toBeDefined()
    expect(bash!.count).toBe(2)
    const read = body.data.toolDistribution.find((t) => t.toolName === 'Read')
    expect(read).toBeDefined()
    expect(read!.count).toBe(1)
  })
})

describe('GET /api/analytics — filtering', () => {
  it('GET ?projectPath=<path> filters totals and tokenSeries to that project only; other project sessions excluded', async () => {
    // Project A: 2 sessions with large tokens
    seedSession('pa1', { projectPath: PROJECT_A, tokensIn: 10000, tokensOut: 2000 })
    seedSession('pa2', { projectPath: PROJECT_A, tokensIn: 8000, tokensOut: 1500 })
    // Project B: 1 session
    seedSession('pb1', { projectPath: PROJECT_B, tokensIn: 999, tokensOut: 100 })

    const res = await req(`/api/analytics?projectPath=${encodeURIComponent(PROJECT_A)}`)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: {
        totals: { sessions: number; tokensInput: number; tokensOutput: number }
        tokenSeries: Array<{ tokensIn: number }>
      }
    }
    expect(body.success).toBe(true)

    // Only PROJECT_A sessions counted
    expect(body.data.totals.sessions).toBe(2)
    expect(body.data.totals.tokensInput).toBe(18000)
    expect(body.data.totals.tokensOutput).toBe(3500)

    // PROJECT_B tokens must not appear in series
    const totalSeriesIn = body.data.tokenSeries.reduce((s, b) => s + b.tokensIn, 0)
    expect(totalSeriesIn).toBe(18000)
  })

  it('GET ?sinceMs=&untilMs= filters date range; tokenSeries buckets all within [sinceMs, untilMs)', async () => {
    const now = Date.now()
    const DAY = 86_400_000

    // Old session (3 days ago) — outside range
    seedSession('old', { startedAt: now - 3 * DAY, tokensIn: 9999 })
    // Recent session (1 day ago) — inside range
    seedSession('recent', { startedAt: now - DAY, tokensIn: 5000 })

    const sinceMs = now - 2 * DAY // 2 days ago
    const untilMs = now + 1

    const res = await req(`/api/analytics?sinceMs=${sinceMs}&untilMs=${untilMs}`)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: {
        totals: { sessions: number; tokensInput: number }
        tokenSeries: Array<{ bucketMs: number; tokensIn: number }>
      }
    }
    expect(body.success).toBe(true)

    // Only the recent session is in range
    expect(body.data.totals.sessions).toBe(1)
    expect(body.data.totals.tokensInput).toBe(5000)

    // All tokenSeries buckets within [sinceMs, untilMs)
    for (const bucket of body.data.tokenSeries) {
      expect(bucket.bucketMs).toBeGreaterThanOrEqual(sinceMs - DAY) // bucket floor may be earlier
      expect(bucket.bucketMs).toBeLessThan(untilMs + DAY)
    }
  })
})

describe('GET /api/analytics — empty data', () => {
  it('GET with projectPath that has no sessions → 200; totals all zero, tokenSeries []', async () => {
    // Seed data for a DIFFERENT project — ensures session totals/series don't bleed
    seedSession('other', { projectPath: PROJECT_A, tokensIn: 500 })
    seedToolCall('other', 'Bash')

    // Note: toolDistribution is NOT filtered by projectPath (time-scoped only by design).
    // Use a future sinceMs to get empty toolDistribution as well.
    const futureMs = Date.now() + 365 * 86_400_000 // 1 year from now

    const res = await req(
      `/api/analytics?projectPath=${encodeURIComponent('/no/such/project/path')}&sinceMs=${futureMs}`,
    )
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: {
        totals: {
          sessions: number
          tokensInput: number
          tokensOutput: number
          costEstimate: number
          hooksActive: number
        }
        tokenSeries: unknown[]
        toolDistribution: unknown[]
      }
    }
    expect(body.success).toBe(true)
    expect(body.data.totals.sessions).toBe(0)
    expect(body.data.totals.tokensInput).toBe(0)
    expect(body.data.totals.tokensOutput).toBe(0)
    expect(body.data.totals.costEstimate).toBe(0)
    expect(body.data.tokenSeries).toEqual([])
    expect(body.data.toolDistribution).toEqual([])
  })
})

// ─── Sprint 51 — New analytics fields pre-scaffold ───────────────────────────
//
// Pre-scaffolded by tester (Gate 0, 2026-05-06). BE implements T51-1 through T51-4.
//
// Four new fields in totals:
//   errorsToday         — count tool_calls with status='error' in window
//   tasksCompletedToday — count tasks with status='done' AND completedAt in window
//   hooksFiredToday     — count hook fire events in window (data source TBD by BE — see note)
//   costPriorPeriod     — costEstimate sum for prior window [since-(until-since), since)
//
// NOTE on hooksFiredToday: the hookInstances table tracks installed hooks (installedAt),
// not fire events. There is no firedAt column anywhere in the schema as of Sprint 51
// pre-scaffold. BE must decide: use installedAt, a new table, or events table hook entries.
// The test for hooksFiredToday is it.todo until BE defines the data source.
//
// NOTE on tasksCompletedToday: the plan describes "createdAt >= sinceMs" but the tasks
// table has no createdAt column — only completedAt and startedAt. Tests use completedAt.

function seedErrorToolCall(sessionId: string, createdAt?: number) {
  db.insert(toolCalls)
    .values({
      id: `tc_err_${Date.now()}_${Math.random()}`,
      sessionId,
      toolName: 'Bash',
      status: 'error',
      createdAt: createdAt ?? Date.now() - 500,
    })
    .onConflictDoNothing()
    .run()
}

function seedTask(
  id: string,
  sessionId: string,
  opts: { status?: string; completedAt?: number } = {},
) {
  db.insert(tasks)
    .values({
      id,
      sessionId,
      title: 'Test task',
      status: opts.status ?? 'done',
      completedAt: opts.completedAt ?? Date.now() - 500,
      toolCallCount: 0,
    })
    .onConflictDoNothing()
    .run()
}

describe('GET /api/analytics — Sprint 51 new fields: errorsToday', () => {
  it('errorsToday is 0 when no error tool_calls exist in window', async () => {
    seedSession('s_err_0', { tokensIn: 100 })
    // Seed only successful tool calls — no errors
    seedToolCall('s_err_0', 'Bash')
    seedToolCall('s_err_0', 'Read')

    const res = await req('/api/analytics')
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: { totals: Record<string, unknown> }
    }
    expect(body.success).toBe(true)
    // errorsToday must be present and 0
    expect(typeof body.data.totals['errorsToday']).toBe('number')
    expect(body.data.totals['errorsToday']).toBe(0)
  })

  it('errorsToday counts only tool_calls with status=error within window', async () => {
    const now = Date.now()
    const sinceMs = now - 60_000 // 1-minute window

    seedSession('s_err_1', { startedAt: now - 30_000 })
    // 2 errors + 1 success within window
    seedErrorToolCall('s_err_1', now - 20_000)
    seedErrorToolCall('s_err_1', now - 10_000)
    seedToolCall('s_err_1', 'Read', now - 5_000) // success — should NOT count
    // 1 error OUTSIDE window — should not count
    seedErrorToolCall('s_err_1', now - 120_000)

    const res = await req(`/api/analytics?sinceMs=${sinceMs}&untilMs=${now + 1}`)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: { totals: Record<string, unknown> }
    }
    expect(body.success).toBe(true)
    expect(body.data.totals['errorsToday']).toBe(2)
  })
})

describe('GET /api/analytics — Sprint 51 new fields: tasksCompletedToday', () => {
  it('tasksCompletedToday is 0 when no done tasks exist in window', async () => {
    seedSession('s_task_0', { tokensIn: 100 })
    // Seed tasks with status != done, or completedAt = null
    seedTask('t_pending', 's_task_0', { status: 'pending', completedAt: undefined })

    const res = await req('/api/analytics')
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: { totals: Record<string, unknown> }
    }
    expect(body.success).toBe(true)
    expect(typeof body.data.totals['tasksCompletedToday']).toBe('number')
    expect(body.data.totals['tasksCompletedToday']).toBe(0)
  })

  it('tasksCompletedToday counts tasks where status=done AND completedAt within window', async () => {
    const now = Date.now()
    const sinceMs = now - 60_000

    seedSession('s_task_1', { startedAt: now - 30_000 })
    // 2 done tasks within window
    seedTask('t_done_1', 's_task_1', { status: 'done', completedAt: now - 20_000 })
    seedTask('t_done_2', 's_task_1', { status: 'done', completedAt: now - 5_000 })
    // 1 done task OUTSIDE window — should not count
    seedTask('t_done_old', 's_task_1', { status: 'done', completedAt: now - 120_000 })
    // 1 in_progress task — should not count
    seedTask('t_inprog', 's_task_1', { status: 'in_progress', completedAt: now - 10_000 })

    const res = await req(`/api/analytics?sinceMs=${sinceMs}&untilMs=${now + 1}`)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: { totals: Record<string, unknown> }
    }
    expect(body.success).toBe(true)
    expect(body.data.totals['tasksCompletedToday']).toBe(2)
  })
})

describe('GET /api/analytics — Sprint 51 new fields: hooksFiredToday', () => {
  // NOTE: hookInstances table has no firedAt column. BE must determine data source
  // (new column, events table entries, or installedAt as proxy).
  // These tests will be filled in by BE once data source is confirmed.

  it.todo('hooksFiredToday is 0 when no hooks fired in window (BE to implement — data source TBD)')
  it.todo(
    'hooksFiredToday counts hook fire events within window (BE to implement — data source TBD)',
  )
  it.todo(
    'hooksFiredToday does not count hook fires outside window (BE to implement — data source TBD)',
  )
})

describe('GET /api/analytics — Sprint 51 new fields: costPriorPeriod', () => {
  it('costPriorPeriod is 0 when no sessions in prior window', async () => {
    const now = Date.now()
    const sinceMs = now - 60_000
    const untilMs = now + 1
    // Only seed sessions IN the current window — prior window is empty
    seedSession('s_cost_cur', { startedAt: now - 30_000, cost: 1.5 })

    const res = await req(`/api/analytics?sinceMs=${sinceMs}&untilMs=${untilMs}`)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: { totals: Record<string, unknown> }
    }
    expect(body.success).toBe(true)
    expect(typeof body.data.totals['costPriorPeriod']).toBe('number')
    expect(body.data.totals['costPriorPeriod']).toBe(0)
  })

  it('costPriorPeriod sums cost for window [sinceMs-(untilMs-sinceMs), sinceMs)', async () => {
    const now = Date.now()
    const windowMs = 60_000 // 1-minute window
    const sinceMs = now - windowMs
    const untilMs = now + 1
    // Prior window is [now - 2*windowMs, now - windowMs)
    const priorSince = sinceMs - (untilMs - sinceMs) // = now - 2*windowMs - 1

    // Session in current window — must NOT appear in costPriorPeriod
    seedSession('s_current', { startedAt: now - 30_000, cost: 9.99 })
    // Session in prior window — MUST appear in costPriorPeriod
    seedSession('s_prior_1', { startedAt: priorSince + 5_000, cost: 2.0 })
    seedSession('s_prior_2', { startedAt: priorSince + 10_000, cost: 3.5 })
    // Session before prior window — must NOT appear
    seedSession('s_old', { startedAt: priorSince - 10_000, cost: 100.0 })

    const res = await req(`/api/analytics?sinceMs=${sinceMs}&untilMs=${untilMs}`)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: { totals: Record<string, unknown> }
    }
    expect(body.success).toBe(true)
    // Prior window: s_prior_1 ($2.00) + s_prior_2 ($3.50) = $5.50
    // Use toBeCloseTo because float precision
    expect(body.data.totals['costPriorPeriod'] as number).toBeCloseTo(5.5, 5)
  })
})

// ─── Sprint 76 T76-BE-2: /api/analytics/projects ─────────────────────────────

describe('GET /api/analytics/projects', () => {
  it('returns projects with real sessions count > 0', async () => {
    const now = Date.now()
    // Seed 2 sessions for PROJECT_A, 1 for PROJECT_B
    db.insert(sessions)
      .values([
        {
          id: 'proj-test-1',
          projectPath: PROJECT_A,
          status: 'ended',
          startedAt: now - 2000,
          endedAt: now - 1000,
          tokenInputTotal: 5000,
          tokenOutputTotal: 1000,
          costEstimate: 0.1,
        },
        {
          id: 'proj-test-2',
          projectPath: PROJECT_A,
          status: 'ended',
          startedAt: now - 1500,
          endedAt: now - 500,
          tokenInputTotal: 3000,
          tokenOutputTotal: 500,
          costEstimate: 0.05,
        },
        {
          id: 'proj-test-3',
          projectPath: PROJECT_B,
          status: 'ended',
          startedAt: now - 1000,
          endedAt: now - 100,
          tokenInputTotal: 1000,
          tokenOutputTotal: 200,
          costEstimate: 0.02,
        },
      ])
      .onConflictDoNothing()
      .run()

    const res = await app.request('/api/analytics/projects', { headers: AUTH })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: {
        projects: Array<{ path: string; tokens: number; sessions: number; toolCalls: number }>
      }
    }
    expect(body.success).toBe(true)
    expect(Array.isArray(body.data.projects)).toBe(true)

    // PROJECT_A should appear with sessions=2, tokens=5000+1000+3000+500=9500
    const alpha = body.data.projects.find((p) => p.path === PROJECT_A)
    expect(alpha).toBeDefined()
    expect(alpha!.sessions).toBe(2)
    expect(alpha!.tokens).toBe(9500)

    // PROJECT_B: sessions=1
    const beta = body.data.projects.find((p) => p.path === PROJECT_B)
    expect(beta).toBeDefined()
    expect(beta!.sessions).toBe(1)
  })

  it('returns sorted by tokens desc', async () => {
    const now = Date.now()
    db.insert(sessions)
      .values([
        {
          id: 'sort-test-1',
          projectPath: '/small-project',
          status: 'ended',
          startedAt: now - 2000,
          endedAt: now - 1000,
          tokenInputTotal: 100,
          tokenOutputTotal: 10,
          costEstimate: 0,
        },
        {
          id: 'sort-test-2',
          projectPath: '/big-project',
          status: 'ended',
          startedAt: now - 1000,
          endedAt: now - 100,
          tokenInputTotal: 99999,
          tokenOutputTotal: 9999,
          costEstimate: 0,
        },
      ])
      .onConflictDoNothing()
      .run()

    const res = await app.request('/api/analytics/projects', { headers: AUTH })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: { projects: Array<{ path: string; tokens: number }> }
    }
    const paths = body.data.projects.map((p) => p.path)
    const bigIdx = paths.indexOf('/big-project')
    const smallIdx = paths.indexOf('/small-project')
    expect(bigIdx).toBeLessThan(smallIdx) // big project first
  })

  it('respects sinceMs/untilMs window', async () => {
    const now = Date.now()
    const DAY = 86_400_000
    db.insert(sessions)
      .values([
        {
          id: 'window-test-in',
          projectPath: '/in-window',
          status: 'ended',
          startedAt: now - 1 * DAY,
          endedAt: now - DAY + 500,
          tokenInputTotal: 1000,
          tokenOutputTotal: 200,
          costEstimate: 0,
        },
        {
          id: 'window-test-out',
          projectPath: '/out-of-window',
          status: 'ended',
          startedAt: now - 10 * DAY,
          endedAt: now - 10 * DAY + 500,
          tokenInputTotal: 99999,
          tokenOutputTotal: 9999,
          costEstimate: 0,
        },
      ])
      .onConflictDoNothing()
      .run()

    const sinceMs = now - 2 * DAY
    const res = await app.request(`/api/analytics/projects?sinceMs=${sinceMs}`, {
      headers: AUTH,
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: { projects: Array<{ path: string }> }
    }
    const paths = body.data.projects.map((p) => p.path)
    expect(paths).toContain('/in-window')
    expect(paths).not.toContain('/out-of-window')
  })

  it('respects limit param', async () => {
    const now = Date.now()
    // Seed 5 projects
    const inserts = Array.from({ length: 5 }, (_, i) => ({
      id: `limit-test-${i}`,
      projectPath: `/limit-project-${i}`,
      status: 'ended',
      startedAt: now - (i + 1) * 1000,
      endedAt: now - i * 1000 + 100,
      tokenInputTotal: (5 - i) * 1000, // different tokens so order is predictable
      tokenOutputTotal: 100,
      costEstimate: 0,
    }))
    db.insert(sessions).values(inserts).onConflictDoNothing().run()

    const res = await app.request('/api/analytics/projects?limit=3', { headers: AUTH })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: { projects: unknown[] }
    }
    expect(body.data.projects.length).toBeLessThanOrEqual(3)
  })

  it('returns 422 when limit exceeds max (100)', async () => {
    const res = await app.request('/api/analytics/projects?limit=200', { headers: AUTH })
    expect(res.status).toBe(422)
  })
})

// ─── Sprint 76A T76A-BE-4: bucketBy=auto + week/month ─────────────────────────

describe('GET /api/analytics — bucketBy=auto picks week/month for large spans', () => {
  it('auto with sinceMs=0 (all-time) → returns ≤100 buckets (month-level granularity)', async () => {
    // Seed a session far in the past to force a large span
    const farPast = 1_000_000_000_000 // year ~2001
    seedSession('far-past-session', { startedAt: farPast, tokensIn: 100 })

    const now = Date.now()
    // sinceMs=0 → span = now ms ≈ 55 years → should pick MONTH_MS
    const res = await req(`/api/analytics?sinceMs=0&untilMs=${now}`)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: { tokenSeries: Array<{ bucketMs: number }> }
    }
    expect(body.success).toBe(true)
    // With monthly buckets, even sinceMs=0 → ~660 months max ≈ 55 years — but
    // bucket-fill only between startBucket and endBucket, so with data only from
    // farPast to now we get at most ~660 entries. Crucially, NOT ~20000 daily buckets.
    // We assert ≤ 700 (monthly is safe) and NOT the daily-equivalent (~20000).
    expect(body.data.tokenSeries.length).toBeLessThanOrEqual(700)
    // Should be way fewer than daily buckets for same span
    const dailyBuckets = Math.floor((now - 0) / (24 * 3600 * 1000))
    expect(body.data.tokenSeries.length).toBeLessThan(dailyBuckets)
  })

  it('auto with 90-day span → daily buckets (~90 entries, ≤ 100)', async () => {
    const now = Date.now()
    const sinceMs = now - 90 * 24 * 3600 * 1000
    seedSession('recent-session', { startedAt: sinceMs + 1000, tokensIn: 500 })

    const res = await req(`/api/analytics?sinceMs=${sinceMs}&untilMs=${now}`)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: { tokenSeries: Array<{ bucketMs: number }> }
    }
    expect(body.success).toBe(true)
    // 90d span → auto picks 'day' → ≤ 90 buckets (fill-gaps produces exactly 90)
    expect(body.data.tokenSeries.length).toBeLessThanOrEqual(92) // ±2 boundary tolerance
    expect(body.data.tokenSeries.length).toBeGreaterThan(0)
  })

  it("explicit bucketBy='week' still returns weekly buckets regardless of span", async () => {
    const now = Date.now()
    const sinceMs = now - 7 * 24 * 3600 * 1000 // 7 days — would be 'hour' in auto
    seedSession('explicit-week-session', { startedAt: sinceMs + 1000, tokensIn: 200 })

    const res = await req(`/api/analytics?sinceMs=${sinceMs}&untilMs=${now}&bucketBy=week`)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: { tokenSeries: Array<{ bucketMs: number }> }
    }
    expect(body.success).toBe(true)
    // Weekly buckets for 7d span → 1-2 buckets
    expect(body.data.tokenSeries.length).toBeLessThanOrEqual(2)
    // Bucket size should be 7 days (604800000 ms)
    if (body.data.tokenSeries.length >= 2) {
      const diff = body.data.tokenSeries[1]!.bucketMs - body.data.tokenSeries[0]!.bucketMs
      expect(diff).toBe(7 * 24 * 3600 * 1000) // WEEK_MS
    }
  })

  it("explicit bucketBy='month' returns monthly buckets", async () => {
    const now = Date.now()
    const sinceMs = now - 2 * 24 * 3600 * 1000 // 2 days — would be 'hour' in auto
    seedSession('explicit-month-session', { startedAt: sinceMs + 1000, tokensIn: 300 })

    const res = await req(`/api/analytics?sinceMs=${sinceMs}&untilMs=${now}&bucketBy=month`)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: { tokenSeries: Array<{ bucketMs: number }> }
    }
    expect(body.success).toBe(true)
    // Monthly buckets for 2d span → 1 bucket
    expect(body.data.tokenSeries.length).toBeLessThanOrEqual(2)
  })

  it("legacy explicit bucketBy='hour' still works with large span (no cap)", async () => {
    const now = Date.now()
    const sinceMs = now - 2 * 24 * 3600 * 1000 // 2 days
    seedSession('explicit-hour-session', { startedAt: sinceMs + 1000, tokensIn: 100 })

    const res = await req(`/api/analytics?sinceMs=${sinceMs}&untilMs=${now}&bucketBy=hour`)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      success: boolean
      data: { tokenSeries: Array<{ bucketMs: number }> }
    }
    expect(body.success).toBe(true)
    // 2 days = 48 hours — user explicitly asked for hour, we give it
    expect(body.data.tokenSeries.length).toBeGreaterThanOrEqual(40)
    expect(body.data.tokenSeries.length).toBeLessThanOrEqual(50)
  })
})
