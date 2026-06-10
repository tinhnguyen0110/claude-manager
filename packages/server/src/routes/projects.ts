/**
 * Sprint 17 — Projects API.
 *
 * GET /api/projects/cwds (T17-debt-2)
 *   — distinct project paths with task counts + last activity
 *   Response: {success:true, data:{items:[{cwd,taskCount,lastActivity}]}}
 *   Sorted: taskCount DESC, lastActivity DESC NULLS LAST
 *
 * GET /api/projects/tasks (T17-1)
 *   ?cwd=<absolute-path>   (required — 422 if missing)
 *   &status=pending|in_progress|done  (optional)
 *   &from=<ISO-date|unix-ms>   (optional — started_at >= from)
 *   &to=<ISO-date|unix-ms>     (optional — started_at <= to)
 *   &limit=50   (optional, default 50, max 200)
 *   &offset=0   (optional, default 0)
 *
 * Response: {success:true, data:{items:Task[], total:number, hasMore:boolean}}
 *
 * JOIN: tasks INNER JOIN sessions ON tasks.session_id = sessions.id
 * WHERE sessions.project_path = ?   (cwd maps to project_path column)
 * ORDER BY tasks.started_at DESC NULLS LAST, tasks.id DESC
 *
 * Auth: opt-in via CCM_AUTH=required (Sprint 15B-A1)
 * Rate-limit: opt-in via CCM_RATE_LIMIT=on (Sprint 15B-A2)
 */

import type { Context, Hono } from 'hono'
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm'
import { z } from 'zod'
import { sessions, tasks } from '../db/schema.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Parse a timestamp string to unix ms.
 * Accepts: ISO 8601 date strings ("2026-05-03T00:00:00Z") or unix ms ("1746230400000").
 * Returns NaN for unparseable input.
 */
function parseTimestamp(val: string): number {
  // Try numeric first (unix ms or s)
  const n = Number(val)
  if (!isNaN(n) && n > 0) return n
  // Try ISO date string
  const d = new Date(val)
  return isNaN(d.getTime()) ? NaN : d.getTime()
}

function ok<T>(c: Context, data: T) {
  return c.json({ success: true as const, data })
}

// ─── Schemas ──────────────────────────────────────────────────────────────────

/** Status values observed in dogfood data (3 values — no "blocked" in current data). */
const TASK_STATUS_ENUM = z.enum(['pending', 'in_progress', 'done'])

const ProjectsTasksQuery = z.object({
  /** Project working directory — maps to sessions.project_path. Required. */
  cwd: z.string().min(1).max(2048),
  /** Filter by status. Omit = all statuses. */
  status: TASK_STATUS_ENUM.optional(),
  /** started_at >= from. ISO date string or unix ms. */
  from: z.string().optional(),
  /** started_at <= to. ISO date string or unix ms. */
  to: z.string().optional(),
  /** Max items to return. Default 50, max 200. */
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** Pagination offset. Default 0. */
  offset: z.coerce.number().int().min(0).default(0),
})

// ─── Route mounting ───────────────────────────────────────────────────────────

export function mountProjectsRoutes(app: Hono): void {
  const auth = bearerAuth()
  const limiter = rateLimit()

  // ── GET /api/projects/tasks ────────────────────────────────────────────────
  // Cross-session task aggregation for a project cwd.
  app.get(
    '/api/projects/tasks',
    auth,
    limiter,
    validateRequest('query', ProjectsTasksQuery),
    (c) => {
      const { cwd, status, from, to, limit, offset } = getValidated<
        z.infer<typeof ProjectsTasksQuery>
      >(c, 'query')
      const db = c.get('db')

      // Parse optional date filters — return 422 for unparseable values
      let fromMs: number | null = null
      let toMs: number | null = null
      if (from !== undefined) {
        fromMs = parseTimestamp(from)
        if (isNaN(fromMs)) {
          return c.json(
            {
              success: false as const,
              error: {
                code: 'validation_failed' as const,
                message: '`from` must be an ISO date string or unix ms timestamp',
              },
            },
            422,
          )
        }
      }
      if (to !== undefined) {
        toMs = parseTimestamp(to)
        if (isNaN(toMs)) {
          return c.json(
            {
              success: false as const,
              error: {
                code: 'validation_failed' as const,
                message: '`to` must be an ISO date string or unix ms timestamp',
              },
            },
            422,
          )
        }
      }

      // Build WHERE clause: sessions.project_path = ? [+ optional task filters]
      // Note: cwd parameter maps to sessions.project_path column (T15B-B1 naming).
      // NULL started_at rows: date filters naturally exclude them (NULL >= X is NULL/falsy).
      const whereClause = and(
        eq(sessions.projectPath, cwd),
        status !== undefined ? eq(tasks.status, status) : undefined,
        fromMs !== null ? gte(tasks.startedAt, fromMs) : undefined,
        toMs !== null ? lte(tasks.startedAt, toMs) : undefined,
      )

      // Count total matching rows (for pagination metadata)
      const countResult = db
        .select({ count: sql<number>`count(*)` })
        .from(tasks)
        .innerJoin(sessions, eq(tasks.sessionId, sessions.id))
        .where(whereClause)
        .get()
      const total = Number(countResult?.count ?? 0)

      // Fetch page of items
      // Sort: started_at DESC NULLS LAST (null rows sink to end), then id DESC (stable)
      const items = db
        .select({
          id: tasks.id,
          sessionId: tasks.sessionId,
          title: tasks.title,
          description: tasks.description,
          status: tasks.status,
          startedAt: tasks.startedAt,
          completedAt: tasks.completedAt,
          toolCallCount: tasks.toolCallCount,
        })
        .from(tasks)
        .innerJoin(sessions, eq(tasks.sessionId, sessions.id))
        .where(whereClause)
        .orderBy(sql`${tasks.startedAt} DESC NULLS LAST`, desc(tasks.id))
        .limit(limit)
        .offset(offset)
        .all()

      return ok(c, {
        items,
        total,
        hasMore: offset + items.length < total,
      })
    },
  )

  // ── GET /api/projects/cwds ─────────────────────────────────────────────────
  // Distinct project paths with task counts + last activity.
  // Used by FE cwd selector to discover available projects without limit=200
  // hack on /api/tracing/sessions (which enforces max 100).
  //
  // LEFT JOIN (not INNER) so cwds with 0 tasks are included (still shows project
  // in selector, just with taskCount=0). Sessions with NULL project_path excluded.
  // Sprint 90C T90C-BE: lastActivity from sessions.startedAt (not tasks.startedAt).
  // Root cwds with 0 tasks (no TodoWrite) were ranking null → invisible in top 10.
  // Sessions always exist for any active project → root cwd now ranks by most recent session.
  app.get('/api/projects/cwds', auth, limiter, (c) => {
    const db = c.get('db')
    const rows = db
      .select({
        cwd: sessions.projectPath,
        taskCount: sql<number>`COUNT(${tasks.id})`,
        lastActivity: sql<number | null>`MAX(${sessions.startedAt})`,
      })
      .from(sessions)
      .leftJoin(tasks, eq(tasks.sessionId, sessions.id))
      .where(sql`${sessions.projectPath} IS NOT NULL`)
      .groupBy(sessions.projectPath)
      .orderBy(sql`MAX(${sessions.startedAt}) DESC NULLS LAST`)
      .all()
    return ok(c, {
      items: rows.map((r) => ({
        cwd: r.cwd as string,
        taskCount: Number(r.taskCount),
        lastActivity: r.lastActivity,
      })),
    })
  })
}
