/**
 * Tracing routes — /api/tracing/* (Sprint 8D T7)
 *
 * Parallel to existing /api/sessions/* but sourced from the JSONL tracing
 * pipeline. Sprint 8E does the cutover; these routes exist for A/B verification.
 *
 * Gate 1 API checklist:
 * ✓ All behind bearerAuth() + rateLimit()
 * ✓ Zod validation on query params (limit/offset bounds, max enforced)
 * ✓ Consistent {success, data, warning?} envelope
 * ✓ 401 auth / 404 not found / 422 validation / 429 rate / 500 internal
 * ✓ Empty results: {items: [], total: 0}
 */

import type { Context, Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { SQL, and, asc, desc, eq, isNotNull, like, or, sql, count } from 'drizzle-orm'
import { z } from 'zod'
import { events, fileCursors, sessions, tasks, toolCalls } from '../db/schema.js'
import type { CcmDb } from '../db/index.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'
import {
  loadTaskCounts,
  toSession,
  toTask,
  toToolCall,
  requireSession,
} from '../routes/sessions.js'
import { resolveTranscriptPath, extractPlansFromTranscript } from './plans.js'

// ─── Local query schemas (different limits from legacy endpoints) ─────────────

// Sprint 52A T52A-7: extended with search, errorsOnly, sinceMs/untilMs, sortBy/sortDir.
// Mirrors SessionListQuery but keeps max limit at 100 (tracing cap).
const TracingSessionListQuery = z
  .object({
    status: z.string().min(1).max(32).optional(),
    projectPath: z.string().min(1).max(1024).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().nonnegative().default(0),
    // search: empty string after trim = no filter. Transform removes it so handler can check `if (q.search)`.
    search: z
      .string()
      .max(256)
      .optional()
      .transform((v) => (v?.trim() ? v.trim() : undefined)),
    // errorsOnly: coerce 'true'/'false' strings correctly (z.coerce.boolean treats any string as truthy)
    errorsOnly: z
      .union([z.literal('true'), z.literal('false'), z.boolean()])
      .transform((v) => v === true || v === 'true')
      .optional(),
    sinceMs: z.coerce.number().int().nonnegative().optional(),
    untilMs: z.coerce.number().int().nonnegative().optional(),
    sortBy: z.enum(['startedAt', 'costEstimate', 'duration', 'errors']).optional(),
    sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
  })
  .refine((d) => d.sinceMs === undefined || d.untilMs === undefined || d.untilMs > d.sinceMs, {
    message: 'untilMs must be greater than sinceMs',
    path: ['untilMs'],
  })

const TracingEventListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(50),
  offset: z.coerce.number().int().nonnegative().default(0),
  eventType: z.string().min(1).max(64).optional(),
})

const TracingToolCallListQuery = z.object({
  toolName: z.string().min(1).max(128).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  offset: z.coerce.number().int().nonnegative().default(0),
})

const SessionIdParam = z.string().min(1).max(128)

// ─── Helpers ─────────────────────────────────────────────────────────────────

function ok<T>(c: Context, data: T) {
  return c.json({ success: true as const, data })
}

function notFound(message: string): never {
  throw new HTTPException(404, { message })
}

function toEvent(row: typeof events.$inferSelect) {
  return {
    id: row.id,
    sessionId: row.sessionId,
    eventType: row.eventType,
    payload: row.payload,
    createdAt: row.createdAt,
    byteOffset: row.byteOffset,
    sourceJsonlPath: row.sourceJsonlPath,
  }
}

// ─── Route mounting ───────────────────────────────────────────────────────────

export function mountTracingRoutes(app: Hono): void {
  const auth = bearerAuth()
  const limit = rateLimit()

  // ── GET /api/tracing/sessions ──────────────────────────────────────────────
  // Sprint 52A T52A-7/8: extended with search, errorsOnly, sinceMs/untilMs,
  // sortBy/sortDir + errorCount per-session field.
  app.get(
    '/api/tracing/sessions',
    auth,
    limit,
    validateRequest('query', TracingSessionListQuery),
    (c) => {
      const q = getValidated<z.infer<typeof TracingSessionListQuery>>(c, 'query')
      const db = c.get('db')

      // Build WHERE conditions
      const conditions = []
      if (q.status) conditions.push(eq(sessions.status, q.status))
      if (q.projectPath) conditions.push(eq(sessions.projectPath, q.projectPath))
      if (q.sinceMs !== undefined) conditions.push(sql`${sessions.startedAt} >= ${q.sinceMs}`)
      if (q.untilMs !== undefined) conditions.push(sql`${sessions.startedAt} < ${q.untilMs}`)

      // search: SQLite LIKE is case-insensitive for ASCII
      if (q.search) {
        const pat = `%${q.search}%`
        conditions.push(
          or(
            like(sessions.id, pat),
            like(sessions.projectPath, pat),
            like(sessions.gitBranch, pat),
          ),
        )
      }

      // errorsOnly: EXISTS subquery — uses idx_tool_calls_session_status (Sprint 52A migration).
      // sql.raw required: ${sessions.id} in Drizzle sql`` interpolates as literal "id", not a reference.
      if (q.errorsOnly) {
        conditions.push(
          sql.raw(
            `EXISTS (SELECT 1 FROM tool_calls WHERE tool_calls.session_id = sessions.id AND tool_calls.status = 'error')`,
          ),
        )
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined

      // errorCount scalar subquery — indexed via idx_tool_calls_session_status.
      // sql.raw required (same reason as errorsOnly above).
      const errorCountExpr = sql.raw(
        `(SELECT count(*) FROM tool_calls tc_err WHERE tc_err.session_id = sessions.id AND tc_err.status = 'error')`,
      )

      // Sprint 90D T90D-BE-3: lastEventAt = MAX(tool_calls.created_at) per session.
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
          orderExpr = sortDirFn(
            sql`coalesce(${sessions.endedAt}, strftime('%s','now')*1000) - ${sessions.startedAt}`,
          )
          break
        case 'errors':
          orderExpr = sortDirFn(
            sql.raw(
              `(SELECT count(*) FROM tool_calls tc_sort WHERE tc_sort.session_id = sessions.id AND tc_sort.status = 'error')`,
            ),
          )
          break
        default:
          // Sprint 90B T90B-BE-4: active sessions first, then startedAt DESC.
          orderExpr = sql`CASE WHEN ${sessions.status} = 'active' THEN 0 ELSE 1 END, ${sessions.startedAt} DESC`
      }

      const rows = db
        .select({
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
    },
  )

  // ── GET /api/tracing/sessions/:id ──────────────────────────────────────────
  app.get('/api/tracing/sessions/:id', auth, limit, (c) => {
    const { id } = c.req.param() as { id: string }
    const parsed = SessionIdParam.safeParse(id)
    if (!parsed.success) throw new HTTPException(400, { message: 'invalid session id' })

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

  // ── GET /api/tracing/sessions/:id/events ──────────────────────────────────
  // Only returns tracing-derived events (sourceJsonlPath IS NOT NULL)
  app.get(
    '/api/tracing/sessions/:id/events',
    auth,
    limit,
    validateRequest('query', TracingEventListQuery),
    (c) => {
      const { id } = c.req.param() as { id: string }
      const q = getValidated<z.infer<typeof TracingEventListQuery>>(c, 'query')
      const db = c.get('db')
      requireSession(db, id)

      // Filter: tracing-derived only (source_jsonl_path IS NOT NULL)
      const conds = [eq(events.sessionId, id), isNotNull(events.sourceJsonlPath)]
      if (q.eventType) conds.push(eq(events.eventType, q.eventType))
      const where = and(...conds)

      const rows = db
        .select()
        .from(events)
        .where(where)
        .orderBy(asc(events.createdAt), asc(events.id))
        .limit(q.limit)
        .offset(q.offset)
        .all()

      const totalRow = db
        .select({ c: sql<number>`count(*)` })
        .from(events)
        .where(where)
        .get()

      return ok(c, {
        items: rows.map(toEvent),
        total: Number(totalRow?.c ?? 0),
      })
    },
  )

  // ── GET /api/tracing/sessions/:id/tool-calls ──────────────────────────────
  app.get(
    '/api/tracing/sessions/:id/tool-calls',
    auth,
    limit,
    validateRequest('query', TracingToolCallListQuery),
    (c) => {
      const { id } = c.req.param() as { id: string }
      const q = getValidated<z.infer<typeof TracingToolCallListQuery>>(c, 'query')
      const db = c.get('db')
      requireSession(db, id)

      const conds = [eq(toolCalls.sessionId, id)]
      if (q.toolName) conds.push(eq(toolCalls.toolName, q.toolName))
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

  // ── GET /api/tracing/sessions/:id/tasks ───────────────────────────────────
  app.get('/api/tracing/sessions/:id/tasks', auth, limit, (c) => {
    const { id } = c.req.param() as { id: string }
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

  // ── GET /api/tracing/sessions/:id/plans ───────────────────────────────────
  // Returns plan snapshots extracted from the session's JSONL transcript.
  // Source: TodoWrite tool_use entries (full TodoWrite history, chronological).
  // mcp__ui__present deferred to Sprint 8F (no real fixture available).
  app.get('/api/tracing/sessions/:id/plans', auth, limit, async (c) => {
    const { id } = c.req.param() as { id: string }
    const db = c.get('db')
    requireSession(db, id)

    const transcriptPath = resolveTranscriptPath(db, id)

    // No transcript path found → return empty list (not an error)
    if (!transcriptPath) {
      return ok(c, [])
    }

    // Path traversal safety: paths originate from file_cursors / events DB columns
    // (not user-supplied input). No external path injection possible here.
    // No-op logger: plans extraction logs warnings for missing files — not
    // critical for the HTTP response. Full logger wiring deferred to Sprint 8F.
    const noopLogger = {
      warn: () => undefined,
      error: () => undefined,
      info: () => undefined,
      debug: () => undefined,
    } as unknown as Parameters<typeof extractPlansFromTranscript>[2]

    const plans = await extractPlansFromTranscript(transcriptPath, id, noopLogger)
    return ok(c, plans)
  })

  // ── GET /api/tracing/health ────────────────────────────────────────────────
  app.get('/api/tracing/health', auth, limit, (c) => {
    const db = c.get('db')
    const tracingState = c.get('tracingState')

    // Count cursors from fileCursors table (observable measure of ingestion coverage)
    const cursorCountRow = db
      .select({ c: sql<number>`count(*)` })
      .from(fileCursors)
      .get()
    const dbCursorCount = Number(cursorCountRow?.c ?? 0)

    // Last event timestamp from tracing-derived rows
    const lastEventRow = db
      .select({ atMs: events.createdAt })
      .from(events)
      .where(isNotNull(events.sourceJsonlPath))
      .orderBy(desc(events.createdAt))
      .limit(1)
      .get()

    const diagnostics = tracingState?.watcherDiagnostics?.() ?? {
      active: [],
      passive: [],
      cursors: 0,
    }

    return ok(c, {
      catchupCompletedAt: tracingState?.catchupCompletedAt ?? null,
      watcherActive: diagnostics.active.length > 0 || diagnostics.passive.length > 0,
      watchedActiveFiles: diagnostics.active,
      cursorCount: diagnostics.cursors > 0 ? diagnostics.cursors : dbCursorCount,
      lastEventAt: lastEventRow?.atMs ?? null,
    })
  })
}
