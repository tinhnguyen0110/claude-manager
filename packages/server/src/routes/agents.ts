/**
 * Multi-agent observability API — Sprint 15B T15B-B5.
 *
 * CEO mandate: replace 4-tool dogfood dance (ls JSONL + grep + ps + DB query)
 * with single curl. Sprint 16 MCP server will wrap these as ccm.activeAgents() etc.
 *
 * Endpoints:
 *   GET /api/agents/active?cwd=<path> — active agent sessions for project
 *   GET /api/sessions/:id/recent?limit=N — last N tool calls
 *   GET /api/sessions/:id/liveness — derived active/idle/stuck/dead classification
 */

import type { Context, Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { desc, eq, and, gte, sql } from 'drizzle-orm'
import { z } from 'zod'
import { sessions, toolCalls } from '../db/schema.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'

// ─── Liveness classification thresholds ──────────────────────────────────────

const ACTIVE_THRESHOLD_S = 30 // last call < 30s ago → active
const IDLE_THRESHOLD_S = 5 * 60 // < 5min → idle
const STUCK_THRESHOLD_S = 30 * 60 // < 30min → stuck; beyond → dead

function classifyLiveness(
  lastCallAgoS: number | null,
): 'active' | 'idle' | 'stuck' | 'dead' | 'no-calls' {
  if (lastCallAgoS === null) return 'no-calls'
  if (lastCallAgoS < ACTIVE_THRESHOLD_S) return 'active'
  if (lastCallAgoS < IDLE_THRESHOLD_S) return 'idle'
  if (lastCallAgoS < STUCK_THRESHOLD_S) return 'stuck'
  return 'dead'
}

function ok<T>(c: Context, data: T) {
  return c.json({ success: true as const, data })
}

// ─── Schemas ─────────────────────────────────────────────────────────────────

const ActiveQuery = z.object({
  cwd: z.string().min(1).max(1024).optional(),
})

const RecentQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(10),
})

// ─── Route mounting ───────────────────────────────────────────────────────────

export function mountAgentRoutes(app: Hono): void {
  const auth = bearerAuth()
  const limit = rateLimit()

  // ── GET /api/agents/active ─────────────────────────────────────────────────
  // Returns active agent sessions for a project (last_activity within 30min).
  app.get('/api/agents/active', auth, limit, validateRequest('query', ActiveQuery), (c) => {
    const { cwd } = getValidated<z.infer<typeof ActiveQuery>>(c, 'query')
    const db = c.get('db')

    const cutoffMs = Date.now() - STUCK_THRESHOLD_S * 1000

    // Find sessions with recent tool calls
    const recentSessions = db
      .select({
        id: sessions.id,
        agentRole: sessions.agentRole,
        projectPath: sessions.projectPath,
        status: sessions.status,
      })
      .from(sessions)
      .where(
        cwd
          ? and(eq(sessions.projectPath, cwd), eq(sessions.status, 'active'))
          : eq(sessions.status, 'active'),
      )
      .all()

    const result = []
    for (const session of recentSessions) {
      // Get last tool call
      const lastCall = db
        .select({
          createdAt: toolCalls.createdAt,
          toolName: toolCalls.toolName,
          status: toolCalls.status,
        })
        .from(toolCalls)
        .where(eq(toolCalls.sessionId, session.id))
        .orderBy(desc(toolCalls.createdAt))
        .limit(1)
        .get()

      if (!lastCall || lastCall.createdAt < cutoffMs) continue

      const lastCallAgoS = Math.round((Date.now() - lastCall.createdAt) / 1000)
      result.push({
        sessionId: session.id,
        agentRole: session.agentRole ?? 'unknown',
        cwd: session.projectPath ?? cwd ?? null,
        lastTool: lastCall.toolName,
        lastCallAgoS,
        status: classifyLiveness(lastCallAgoS),
      })
    }

    // Sort by most recently active
    result.sort((a, b) => a.lastCallAgoS - b.lastCallAgoS)
    return ok(c, result)
  })

  // ── GET /api/sessions/:id/recent ───────────────────────────────────────────
  // Last N tool calls for a session.
  app.get('/api/sessions/:id/recent', auth, limit, validateRequest('query', RecentQuery), (c) => {
    const { id } = c.req.param()
    const { limit: n } = getValidated<z.infer<typeof RecentQuery>>(c, 'query')
    const db = c.get('db')

    const exists = db.select({ id: sessions.id }).from(sessions).where(eq(sessions.id, id)).get()
    if (!exists) throw new HTTPException(404, { message: `session '${id}' not found` })

    const calls = db
      .select({
        id: toolCalls.id,
        toolName: toolCalls.toolName,
        status: toolCalls.status,
        createdAt: toolCalls.createdAt,
        durationMs: toolCalls.durationMs,
        hookEvent: toolCalls.hookEvent,
      })
      .from(toolCalls)
      .where(eq(toolCalls.sessionId, id))
      .orderBy(desc(toolCalls.createdAt))
      .limit(n)
      .all()

    return ok(
      c,
      calls.map((tc) => ({
        id: tc.id,
        toolName: tc.toolName,
        status: tc.status,
        createdAt: tc.createdAt,
        durationMs: tc.durationMs,
        hookEvent: tc.hookEvent,
        // Input preview: do a DB query for input separately to avoid large payloads
        // (full input available via tool_calls detail endpoint when needed)
      })),
    )
  })

  // ── GET /api/sessions/:id/liveness ────────────────────────────────────────
  // Derived active/idle/stuck/dead classification.
  app.get('/api/sessions/:id/liveness', auth, limit, (c) => {
    const { id } = c.req.param()
    const db = c.get('db')

    const session = db.select().from(sessions).where(eq(sessions.id, id)).get()
    if (!session) throw new HTTPException(404, { message: `session '${id}' not found` })

    const lastCall = db
      .select({ createdAt: toolCalls.createdAt, toolName: toolCalls.toolName })
      .from(toolCalls)
      .where(eq(toolCalls.sessionId, id))
      .orderBy(desc(toolCalls.createdAt))
      .limit(1)
      .get()

    const lastCallAgoS = lastCall ? Math.round((Date.now() - lastCall.createdAt) / 1000) : null
    const liveness = classifyLiveness(lastCallAgoS)

    const reasoning: Record<string, string> = {
      active: `last tool call ${lastCallAgoS}s ago (< ${ACTIVE_THRESHOLD_S}s threshold)`,
      idle: `last tool call ${lastCallAgoS}s ago (${ACTIVE_THRESHOLD_S}–${IDLE_THRESHOLD_S}s range)`,
      stuck: `last tool call ${lastCallAgoS}s ago (${IDLE_THRESHOLD_S}–${STUCK_THRESHOLD_S}s range)`,
      dead: `last tool call ${lastCallAgoS}s ago (> ${STUCK_THRESHOLD_S}s threshold)`,
      'no-calls': 'no tool calls recorded for this session',
    }

    return ok(c, {
      sessionId: id,
      agentRole: session.agentRole ?? 'unknown',
      status: liveness,
      lastCallAgoS,
      lastTool: lastCall?.toolName ?? null,
      reasoning: reasoning[liveness] ?? 'unknown',
    })
  })
}
