// Analytics route — Sprint 4 / T22.
//
// Sprint 4 ships a "basic" version: totals over the last 30 days plus
// per-day token series + per-tool counts. Full charts (Screen 12) land in
// Sprint 24; the response shape is already the canonical `AnalyticsSummary`
// so the dashboard doesn't have to migrate later.

import type { Context, Hono } from 'hono'
import { and, eq, gte, lt, sql } from 'drizzle-orm'
import { hookInstances, sessions, tasks, toolCalls } from '../db/schema.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'
import { AnalyticsQuery, AgentUsageQuery, AnalyticsProjectsQuery } from '@ccm/contracts'

const DEFAULT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const WEEK_MS = 7 * DAY_MS
const MONTH_MS = 30 * DAY_MS // approximate; Gregorian variation acceptable for analytics

/**
 * Sprint 76A T76A-BE-2 — Auto-pick bucket granularity based on span size.
 * Prevents >100 buckets for wide ranges (e.g. sinceMs=0 = all-time).
 *   span ≤ 1 day   → hour  (max 24 buckets)
 *   span ≤ 60 days → day   (max 60 buckets)
 *   span ≤ 365 days → week (max ~52 buckets)
 *   span > 365 days → month (max ~60 buckets for 5 years)
 */
function resolvedBucketSize(
  bucketBy: 'hour' | 'day' | 'week' | 'month' | 'auto',
  spanMs: number,
): number {
  if (bucketBy !== 'auto') {
    if (bucketBy === 'hour') return HOUR_MS
    if (bucketBy === 'week') return WEEK_MS
    if (bucketBy === 'month') return MONTH_MS
    return DAY_MS // 'day'
  }
  // auto
  if (spanMs <= DAY_MS) return HOUR_MS
  if (spanMs <= 60 * DAY_MS) return DAY_MS
  if (spanMs <= 365 * DAY_MS) return WEEK_MS
  return MONTH_MS
}

function ok<T>(c: Context, data: T) {
  return c.json({ success: true as const, data })
}

export function mountAnalyticsRoutes(app: Hono): void {
  const auth = bearerAuth()
  const limit = rateLimit()

  app.get('/api/analytics', auth, limit, validateRequest('query', AnalyticsQuery), (c) => {
    const q = getValidated<{
      sinceMs?: number
      untilMs?: number
      projectPath?: string
      provider?: string
      bucketBy: 'hour' | 'day' | 'week' | 'month' | 'auto'
    }>(c, 'query')
    const db = c.get('db')

    const now = Date.now()
    const sinceMs = q.sinceMs ?? now - DEFAULT_WINDOW_MS
    // `untilMs` is exclusive per OpenAPI spec; default to `now + 1` so a
    // tool call created in the same millisecond as this request is still
    // counted.
    const untilMs = q.untilMs ?? now + 1

    // Sessions in window — apply optional filters.
    const sessConds = [gte(sessions.startedAt, sinceMs), lt(sessions.startedAt, untilMs)]
    if (q.projectPath) sessConds.push(eq(sessions.projectPath, q.projectPath))
    if (q.provider) sessConds.push(eq(sessions.modelProvider, q.provider))
    const sessWhere = and(...sessConds)

    const totalsRow = db
      .select({
        sessions: sql<number>`count(*)`,
        tokensInput: sql<number>`coalesce(sum(${sessions.tokenInputTotal}), 0)`,
        tokensOutput: sql<number>`coalesce(sum(${sessions.tokenOutputTotal}), 0)`,
        costEstimate: sql<number>`coalesce(sum(${sessions.costEstimate}), 0)`,
      })
      .from(sessions)
      .where(sessWhere)
      .get()

    const hooksActiveRow = db
      .select({ c: sql<number>`count(*)` })
      .from(hookInstances)
      .where(eq(hookInstances.enabled, true))
      .get()

    // Per-bucket token series. Sprint 38D: bucketBy='hour' supports today-only histograms.
    // Sprint 76A: 'week'/'month'/'auto' added. Auto-picks granularity from span to cap buckets.
    const bucketSize = resolvedBucketSize(q.bucketBy, untilMs - sinceMs)
    const bucket = sql<number>`(${sessions.startedAt} / ${bucketSize}) * ${bucketSize}`
    const seriesRowsRaw = db
      .select({
        bucketMs: bucket,
        tokensIn: sql<number>`coalesce(sum(${sessions.tokenInputTotal}), 0)`,
        tokensOut: sql<number>`coalesce(sum(${sessions.tokenOutputTotal}), 0)`,
      })
      .from(sessions)
      .where(sessWhere)
      .groupBy(bucket)
      .orderBy(bucket)
      .all()

    // Sprint 38E: fill missing buckets with zeros so the FE chart renders a
    // consistent 24-bar histogram (rather than only the 6 hours that had
    // activity). Anchor each bucket on bucketSize boundary so labels align.
    const startBucket = Math.floor(sinceMs / bucketSize) * bucketSize
    const endBucket = Math.floor((untilMs - 1) / bucketSize) * bucketSize
    const seriesMap = new Map<number, { tokensIn: number; tokensOut: number }>(
      seriesRowsRaw.map((r) => [
        Number(r.bucketMs),
        { tokensIn: Number(r.tokensIn), tokensOut: Number(r.tokensOut) },
      ]),
    )
    const seriesRows: Array<{ bucketMs: number; tokensIn: number; tokensOut: number }> = []
    for (let b = startBucket; b <= endBucket; b += bucketSize) {
      const hit = seriesMap.get(b)
      seriesRows.push({
        bucketMs: b,
        tokensIn: hit?.tokensIn ?? 0,
        tokensOut: hit?.tokensOut ?? 0,
      })
    }

    // Tool distribution (top by count).
    const toolConds = [gte(toolCalls.createdAt, sinceMs), lt(toolCalls.createdAt, untilMs)]
    const toolRows = db
      .select({
        toolName: toolCalls.toolName,
        count: sql<number>`count(*)`,
      })
      .from(toolCalls)
      .where(and(...toolConds))
      .groupBy(toolCalls.toolName)
      .orderBy(sql`count(*) desc`)
      .all()

    // Sprint 51 T51-1 — count tool_calls with status='error' in window.
    // Returns 0 (not null) when no error rows exist.
    const errorsTodayRow = db
      .select({ c: sql<number>`count(*)` })
      .from(toolCalls)
      .where(
        and(
          eq(toolCalls.status, 'error'),
          gte(toolCalls.createdAt, sinceMs),
          lt(toolCalls.createdAt, untilMs),
        ),
      )
      .get()

    // Sprint 51 T51-2 — count tasks completed in window.
    // tasks.completedAt is populated when status='done' (195/372 rows in production).
    // tasks has no createdAt; fallback is startedAt for rows pre-dating completedAt.
    const tasksCompletedTodayRow = db
      .select({ c: sql<number>`count(*)` })
      .from(tasks)
      .where(
        and(
          eq(tasks.status, 'done'),
          gte(sql`coalesce(${tasks.completedAt}, ${tasks.startedAt})`, sinceMs),
          lt(sql`coalesce(${tasks.completedAt}, ${tasks.startedAt})`, untilMs),
        ),
      )
      .get()

    // Sprint 69 T69-2 — count tool_calls (= hooks fired = tool calls made) in window.
    // Sprint 51 originally counted hookInstances.installedAt (wrong: that's "installed today").
    // Now counts tool_calls.createdAt in window, which = tools invoked = hooks that fired.
    // Semantic: "hooks fired today" ≈ "tool calls executed today" on this CCM instance.
    const hooksFiredTodayRow = db
      .select({ c: sql<number>`count(*)` })
      .from(toolCalls)
      .where(and(gte(toolCalls.createdAt, sinceMs), lt(toolCalls.createdAt, untilMs)))
      .get()

    // Sprint 51 T51-4 — cost of sessions in the prior window (for delta calc).
    // Prior window: [priorSinceMs, sinceMs). windowSize = untilMs - sinceMs.
    // Uses resolved untilMs (not q.untilMs) so window math is consistent when
    // caller omits untilMs (untilMs = now + 1, giving ~24h window).
    const windowSize = untilMs - sinceMs
    const priorSinceMs = sinceMs - windowSize
    const costPriorPeriodRow = db
      .select({ total: sql<number>`coalesce(sum(${sessions.costEstimate}), 0)` })
      .from(sessions)
      .where(and(gte(sessions.startedAt, priorSinceMs), lt(sessions.startedAt, sinceMs)))
      .get()

    return ok(c, {
      totals: {
        sessions: Number(totalsRow?.sessions ?? 0),
        tokensInput: Number(totalsRow?.tokensInput ?? 0),
        tokensOutput: Number(totalsRow?.tokensOutput ?? 0),
        costEstimate: Number(totalsRow?.costEstimate ?? 0),
        hooksActive: Number(hooksActiveRow?.c ?? 0),
        errorsToday: Number(errorsTodayRow?.c ?? 0),
        tasksCompletedToday: Number(tasksCompletedTodayRow?.c ?? 0),
        hooksFiredToday: Number(hooksFiredTodayRow?.c ?? 0),
        costPriorPeriod: Number(costPriorPeriodRow?.total ?? 0),
      },
      tokenSeries: seriesRows.map((r) => ({
        bucketMs: Number(r.bucketMs),
        tokensIn: Number(r.tokensIn),
        tokensOut: Number(r.tokensOut),
      })),
      toolDistribution: toolRows.map((r) => ({
        toolName: r.toolName,
        count: Number(r.count),
      })),
    })
  })

  // ── GET /api/analytics/agent-usage ──────────────────────────────────────
  // Sprint 24B: per-agentRole session + token counts (for dashboard charts).
  app.get(
    '/api/analytics/agent-usage',
    auth,
    limit,
    validateRequest('query', AgentUsageQuery),
    (c) => {
      const q = getValidated<{ sinceMs?: number; untilMs?: number }>(c, 'query')
      const db = c.get('db')

      const conds: ReturnType<typeof gte>[] = []
      if (q.sinceMs !== undefined) conds.push(gte(sessions.startedAt, q.sinceMs))
      if (q.untilMs !== undefined) conds.push(lt(sessions.startedAt, q.untilMs))
      const whereClause = conds.length > 0 ? and(...conds) : undefined

      const rows = db
        .select({
          agentRole: sessions.agentRole,
          sessions: sql<number>`COUNT(*)`,
          tokensIn: sql<number>`COALESCE(SUM(${sessions.tokenInputTotal}), 0)`,
          tokensOut: sql<number>`COALESCE(SUM(${sessions.tokenOutputTotal}), 0)`,
        })
        .from(sessions)
        .where(whereClause)
        .groupBy(sessions.agentRole)
        .all()

      return ok(c, {
        items: rows.map((r) => ({
          agentRole: r.agentRole ?? 'unknown',
          sessions: Number(r.sessions),
          tokensIn: Number(r.tokensIn),
          tokensOut: Number(r.tokensOut),
        })),
      })
    },
  )

  // ── GET /api/analytics/projects ──────────────────────────────────────────
  // Sprint 76 T76-BE-2: per-project token + session + tool_call counts.
  // Fixes ProjectBreakdown sessions=0 (was hardcoded 0 in FE; now real aggregate).
  // LEFT JOIN tool_calls so sessions with 0 tool calls still appear.
  app.get(
    '/api/analytics/projects',
    auth,
    limit,
    validateRequest('query', AnalyticsProjectsQuery),
    (c) => {
      const q = getValidated<{ sinceMs?: number; untilMs?: number; limit: number }>(c, 'query')
      const db = c.get('db')

      const now = Date.now()
      const sinceMs = q.sinceMs ?? now - DEFAULT_WINDOW_MS
      const untilMs = q.untilMs ?? now + 1

      const rows = db
        .select({
          path: sessions.projectPath,
          tokens: sql<number>`COALESCE(SUM(${sessions.tokenInputTotal} + ${sessions.tokenOutputTotal}), 0)`,
          sessionCount: sql<number>`COUNT(DISTINCT ${sessions.id})`,
          toolCallCount: sql<number>`COUNT(${toolCalls.id})`,
        })
        .from(sessions)
        .leftJoin(toolCalls, eq(toolCalls.sessionId, sessions.id))
        .where(
          and(
            gte(sessions.startedAt, sinceMs),
            lt(sessions.startedAt, untilMs),
            sql`${sessions.projectPath} IS NOT NULL`,
          ),
        )
        .groupBy(sessions.projectPath)
        .orderBy(
          sql`COALESCE(SUM(${sessions.tokenInputTotal} + ${sessions.tokenOutputTotal}), 0) DESC`,
        )
        .limit(q.limit)
        .all()

      return ok(c, {
        projects: rows
          .filter((r) => r.path !== null)
          .map((r) => ({
            path: r.path as string,
            tokens: Number(r.tokens),
            sessions: Number(r.sessionCount),
            toolCalls: Number(r.toolCallCount),
          })),
      })
    },
  )
}
