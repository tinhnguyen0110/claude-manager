// REST sessions routes — Sprint 4 / T22.
// Read-only surface backing Screens 1/2/3/4 in the dashboard.

import type { Context, Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { SQL, and, asc, desc, eq, gte, inArray, like, lt, or, sql } from 'drizzle-orm'
import { events, plans, sessions, tasks, toolCalls } from '../db/schema.js'
import type { CcmDb } from '../db/index.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'
import { SessionListQuery, TimelineQuery, ToolCallListQuery } from '@ccm/contracts'

interface SessionIdParam {
  id: string
}

function ok<T>(c: Context, data: T) {
  return c.json({ success: true as const, data })
}

function notFound(message: string): never {
  throw new HTTPException(404, { message })
}

export function mountSessionRoutes(app: Hono): void {
  const auth = bearerAuth()
  const limit = rateLimit()

  // ── GET /api/sessions ──────────────────────────────────────────────────
  // Sprint 52A T52A-7/8: extended with search, errorsOnly, sinceMs/untilMs,
  // sortBy/sortDir params + errorCount per-session field.
  app.get('/api/sessions', auth, limit, validateRequest('query', SessionListQuery), (c) => {
    const q = getValidated<{
      status?: string
      projectPath?: string
      limit: number
      offset: number
      search?: string
      errorsOnly?: boolean
      sinceMs?: number
      untilMs?: number
      sortBy?: 'startedAt' | 'costEstimate' | 'duration' | 'errors'
      sortDir: 'asc' | 'desc'
    }>(c, 'query')
    const db = c.get('db')

    // Build WHERE conditions
    const conditions = []
    if (q.status) conditions.push(eq(sessions.status, q.status))
    if (q.projectPath) conditions.push(eq(sessions.projectPath, q.projectPath))
    if (q.sinceMs !== undefined) conditions.push(gte(sessions.startedAt, q.sinceMs))
    if (q.untilMs !== undefined) conditions.push(lt(sessions.startedAt, q.untilMs))

    // search: trim already done by Zod min(1); SQLite LIKE is case-insensitive for ASCII
    if (q.search) {
      const pat = `%${q.search}%`
      conditions.push(
        or(like(sessions.id, pat), like(sessions.projectPath, pat), like(sessions.gitBranch, pat)),
      )
    }

    // errorsOnly: EXISTS subquery — sessions that have at least one error tool_call.
    // Uses sql.raw so sessions.id in subquery references outer sessions row (not a literal "id").
    // idx_tool_calls_session_status covers (session_id, status) — see migration 0009.
    if (q.errorsOnly) {
      conditions.push(
        sql.raw(
          `EXISTS (SELECT 1 FROM tool_calls WHERE tool_calls.session_id = sessions.id AND tool_calls.status = 'error')`,
        ),
      )
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined

    // errorCount scalar subquery — always included so FE gets the field on every row.
    // sql.raw required: ${sessions.id} in Drizzle sql`` interpolates as column name literal "id",
    // not sessions.id reference, making the correlated subquery return 0 for all rows.
    const errorCountExpr = sql.raw(
      `(SELECT count(*) FROM tool_calls tc_err WHERE tc_err.session_id = sessions.id AND tc_err.status = 'error')`,
    )

    // Sprint 90D T90D-BE-2: lastEventAt = MAX(tool_calls.created_at) per session.
    // null for sessions with 0 tool_calls (empty sessions). Uses idx_tool_calls_session_id.
    const lastEventAtExpr = sql.raw(
      `(SELECT MAX(created_at) FROM tool_calls WHERE tool_calls.session_id = sessions.id)`,
    )

    // ORDER BY
    const sortDirFn = q.sortDir === 'asc' ? asc : desc
    let orderExpr: SQL
    switch (q.sortBy) {
      case 'costEstimate':
        orderExpr = sortDirFn(sessions.costEstimate)
        break
      case 'duration':
        // duration = endedAt - startedAt; active sessions use current time
        orderExpr = sortDirFn(
          sql`coalesce(${sessions.endedAt}, strftime('%s','now')*1000) - ${sessions.startedAt}`,
        )
        break
      case 'errors':
        // order by error count — reuses same indexed subquery pattern
        orderExpr = sortDirFn(
          sql.raw(
            `(SELECT count(*) FROM tool_calls tc_sort WHERE tc_sort.session_id = sessions.id AND tc_sort.status = 'error')`,
          ),
        )
        break
      default:
        // Sprint 90B T90B-BE-4: active sessions first, then by startedAt DESC.
        // Resumed sessions (status='active', old startedAt) surface before ended ones.
        // Only applies to default sort (no explicit sortBy). Explicit sortBy overrides.
        orderExpr = sql`CASE WHEN ${sessions.status} = 'active' THEN 0 ELSE 1 END, ${sessions.startedAt} DESC`
    }

    const rows = db
      .select({
        // Spread all session columns
        id: sessions.id,
        projectPath: sessions.projectPath,
        status: sessions.status,
        logLevel: sessions.logLevel,
        modelProvider: sessions.modelProvider,
        startedAt: sessions.startedAt,
        endedAt: sessions.endedAt,
        tokenInputTotal: sessions.tokenInputTotal,
        tokenOutputTotal: sessions.tokenOutputTotal,
        costEstimate: sessions.costEstimate,
        agentRole: sessions.agentRole,
        transcriptPath: sessions.transcriptPath,
        gitBranch: sessions.gitBranch,
        entrypoint: sessions.entrypoint,
        errorCount: errorCountExpr,
        lastEventAt: lastEventAtExpr,
      })
      .from(sessions)
      .where(whereClause)
      .orderBy(orderExpr)
      .limit(q.limit)
      .offset(q.offset)
      .all()

    const totalRow = db
      .select({ c: sql<number>`count(*)` })
      .from(sessions)
      .where(whereClause)
      .get()

    const counts = loadTaskCounts(
      db,
      rows.map((r) => r.id),
    )

    return ok(c, {
      items: rows.map((r) => {
        const lastEv = r.lastEventAt
        return toSession(
          r,
          counts.get(r.id),
          Number(r.errorCount ?? 0),
          typeof lastEv === 'number' ? lastEv : null,
        )
      }),
      total: Number(totalRow?.c ?? 0),
    })
  })

  // ── GET /api/sessions/with-plans ──────────────────────────────────────
  // Sprint 19C: returns ALL sessions that have at least one plan, sorted by
  // most-recent plan DESC. Fixes PlanPicker showing only latest 100 sessions
  // (which missed older plan-bearing sessions).
  app.get('/api/sessions/with-plans', auth, limit, (c) => {
    const db = c.get('db')
    const planRows = db
      .select({
        sessionId: plans.sessionId,
        planCount: sql<number>`COUNT(${plans.id})`,
        latestPlanAt: sql<number>`MAX(${plans.createdAt})`,
      })
      .from(plans)
      .groupBy(plans.sessionId)
      .orderBy(desc(sql`MAX(${plans.createdAt})`))
      .all()

    if (planRows.length === 0) return ok(c, { items: [] })

    const sessionIds = planRows.map((r) => r.sessionId)
    const sessionRows = db.select().from(sessions).where(inArray(sessions.id, sessionIds)).all()
    const byId = new Map(sessionRows.map((s) => [s.id, s]))
    const counts = loadTaskCounts(db, sessionIds)

    const items = planRows
      .map((r) => {
        const s = byId.get(r.sessionId)
        if (!s) return null // plan references session that was deleted — skip
        return { ...toSession(s, counts.get(s.id)), planCount: Number(r.planCount) }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)

    return ok(c, { items })
  })

  // ── GET /api/sessions/:id ──────────────────────────────────────────────
  app.get('/api/sessions/:id', auth, limit, (c) => {
    const { id } = c.req.param() as SessionIdParam
    const db = c.get('db')
    const row = db.select().from(sessions).where(eq(sessions.id, id)).get()
    if (!row) notFound(`session '${id}' not found`)
    const counts = loadTaskCounts(db, [row.id])
    // Sprint 90D T90D-BE-5: include lastEventAt on single-session GET
    const lastEventRow = db
      .select({ v: sql<number | null>`MAX(${toolCalls.createdAt})` })
      .from(toolCalls)
      .where(eq(toolCalls.sessionId, row.id))
      .get()
    return ok(c, toSession(row, counts.get(row.id), undefined, lastEventRow?.v ?? null))
  })

  // ── GET /api/sessions/:id/tasks ────────────────────────────────────────
  app.get('/api/sessions/:id/tasks', auth, limit, (c) => {
    const { id } = c.req.param() as SessionIdParam
    const db = c.get('db')
    requireSession(db, id)
    const rows = db
      .select()
      .from(tasks)
      .where(eq(tasks.sessionId, id))
      .orderBy(asc(tasks.startedAt))
      .all()
    return ok(c, rows.map(toTask))
  })

  // ── GET /api/sessions/:id/plans ────────────────────────────────────────
  app.get('/api/sessions/:id/plans', auth, limit, (c) => {
    const { id } = c.req.param() as SessionIdParam
    const db = c.get('db')
    requireSession(db, id)
    const rows = db
      .select()
      .from(plans)
      .where(eq(plans.sessionId, id))
      .orderBy(asc(plans.version))
      .all()
    return ok(c, rows.map(toPlan))
  })

  // ── GET /api/sessions/:id/tool-calls ───────────────────────────────────
  app.get(
    '/api/sessions/:id/tool-calls',
    auth,
    limit,
    validateRequest('query', ToolCallListQuery),
    (c) => {
      const { id } = c.req.param() as SessionIdParam
      const q = getValidated<{
        toolName?: string
        status?: string
        limit: number
        offset: number
      }>(c, 'query')
      const db = c.get('db')
      requireSession(db, id)

      const conds = [eq(toolCalls.sessionId, id)]
      if (q.toolName) conds.push(eq(toolCalls.toolName, q.toolName))
      if (q.status) conds.push(eq(toolCalls.status, q.status))
      const where = and(...conds)

      const rows = db
        .select()
        .from(toolCalls)
        .where(where)
        .orderBy(asc(toolCalls.createdAt))
        .limit(q.limit)
        .offset(q.offset)
        .all()
      const totalRow = db
        .select({ c: sql<number>`count(*)` })
        .from(toolCalls)
        .where(where)
        .get()

      return ok(c, {
        items: rows.map(toToolCall),
        total: Number(totalRow?.c ?? 0),
      })
    },
  )

  // ── GET /api/sessions/:id/timeline ─────────────────────────────────────
  app.get(
    '/api/sessions/:id/timeline',
    auth,
    limit,
    validateRequest('query', TimelineQuery),
    (c) => {
      const { id } = c.req.param() as SessionIdParam
      const q = getValidated<{ sinceMs?: number; untilMs?: number; limit: number }>(c, 'query')
      const db = c.get('db')
      requireSession(db, id)

      const evtConds = [eq(events.sessionId, id)]
      if (q.sinceMs !== undefined) evtConds.push(gte(events.createdAt, q.sinceMs))
      if (q.untilMs !== undefined) evtConds.push(lt(events.createdAt, q.untilMs))

      const evtRows = db
        .select()
        .from(events)
        .where(and(...evtConds))
        .orderBy(asc(events.createdAt), asc(events.id))
        .limit(q.limit)
        .all()

      // Map to TimelineEntry shape per OpenAPI. Discriminator `kind`
      // captures the source. Tool calls are surfaced separately because
      // they're indexed there too — Sprint 4 only emits `event` entries
      // (richer mapping comes when Screen 3 lands).
      const timeline = evtRows.map((row) => ({
        kind: 'event' as const,
        atMs: row.createdAt,
        sessionId: row.sessionId ?? undefined,
        ref: { id: row.id, eventType: row.eventType, payload: row.payload },
      }))

      return ok(c, timeline)
    },
  )
}

// ─── helpers ──────────────────────────────────────────────────────────────

export function requireSession(db: CcmDb, id: string): void {
  const exists = db.select({ id: sessions.id }).from(sessions).where(eq(sessions.id, id)).get()
  if (!exists) notFound(`session '${id}' not found`)
}

export interface TaskCounts {
  taskCount: number
  taskDoneCount: number
}

/**
 * Aggregate task counts per session in a single grouped query.
 * Returns a Map keyed by sessionId. Sessions with no tasks are absent
 * from the map (callers default to 0).
 *
 * Sprint 8 / T_42 — added so the dashboard's session cards can render
 * `tasksDone/tasksTotal` from the initial fetch without a per-card N+1.
 */
export function loadTaskCounts(db: CcmDb, sessionIds: string[]): Map<string, TaskCounts> {
  const out = new Map<string, TaskCounts>()
  if (sessionIds.length === 0) return out
  const rows = db
    .select({
      sessionId: tasks.sessionId,
      total: sql<number>`count(*)`,
      done: sql<number>`sum(case when ${tasks.status} = 'done' then 1 else 0 end)`,
    })
    .from(tasks)
    .where(inArray(tasks.sessionId, sessionIds))
    .groupBy(tasks.sessionId)
    .all()
  for (const r of rows) {
    out.set(r.sessionId, {
      taskCount: Number(r.total ?? 0),
      taskDoneCount: Number(r.done ?? 0),
    })
  }
  return out
}

export function toSession(
  row: typeof sessions.$inferSelect,
  counts?: TaskCounts,
  errorCount?: number,
  lastEventAt?: number | null,
) {
  return {
    id: row.id,
    projectPath: row.projectPath ?? undefined,
    status: row.status,
    logLevel: row.logLevel ?? undefined,
    modelProvider: row.modelProvider ?? undefined,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    tokenInputTotal: row.tokenInputTotal,
    tokenOutputTotal: row.tokenOutputTotal,
    costEstimate: row.costEstimate,
    // Sprint 38B T38B-3: git branch from JSONL gitBranch field
    gitBranch: row.gitBranch ?? undefined,
    // Sprint 39 T39-4: agent role (architect/be/fe/tester) from Sprint 15B
    agentRole: row.agentRole ?? undefined,
    taskCount: counts?.taskCount ?? 0,
    taskDoneCount: counts?.taskDoneCount ?? 0,
    // Sprint 52A T52A-8: error count (0 when undefined — not all callers compute it)
    errorCount: errorCount ?? 0,
    // Sprint 79 T79-BE-3: entrypoint (cli/sdk-py/sdk-ts/mcp/unknown)
    entrypoint: row.entrypoint ?? undefined,
    // Sprint 90D T90D-BE-2: last tool_call timestamp (null for sessions with 0 tool_calls)
    lastEventAt: lastEventAt ?? null,
  }
}

export function toTask(row: typeof tasks.$inferSelect) {
  return {
    id: row.id,
    sessionId: row.sessionId,
    title: row.title,
    description: row.description ?? undefined,
    status: row.status,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    toolCallCount: row.toolCallCount,
  }
}

function toPlan(row: typeof plans.$inferSelect) {
  return {
    id: row.id,
    sessionId: row.sessionId,
    content: row.content,
    version: row.version,
    createdAt: row.createdAt,
    // Sprint 77 T77-BE-6: new provenance fields (all plans now ExitPlanMode — legacy deleted)
    planFilePath: row.planFilePath ?? null,
    source: (row.source ?? 'ExitPlanMode') as 'ExitPlanMode',
  }
}

export function toToolCall(row: typeof toolCalls.$inferSelect) {
  // outputPreview: first 80 chars of output for FE tooltip, without shipping full content.
  // Rule: strings sliced directly; objects/arrays JSON-stringified then sliced.
  // Undefined when output is null/undefined.
  let outputPreview: string | undefined
  if (row.output !== null && row.output !== undefined) {
    const raw = typeof row.output === 'string' ? row.output : JSON.stringify(row.output)
    outputPreview = raw.slice(0, 80)
  }

  return {
    id: row.id,
    sessionId: row.sessionId,
    toolName: row.toolName,
    input: row.input,
    output: row.output,
    // durationMs: always null — PostToolUse rows record completion time only.
    // No start-time FK to PreToolUse rows. FE approximates with consecutive createdAt gap.
    durationMs: row.durationMs,
    status: row.status,
    createdAt: row.createdAt,
    outputPreview,
  }
}
