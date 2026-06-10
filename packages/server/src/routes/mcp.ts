/**
 * MCP server — Sprint 16 T16-1 through T16-4.
 *
 * JSON-RPC 2.0 over HTTP at POST /mcp.
 * Per DECISIONS.md "API-first, MCP-wraps-API" — thin wrapper over existing APIs.
 *
 * Tools exposed:
 *   ccm.active_agents    — wraps GET /api/agents/active
 *   ccm.session_recent   — wraps GET /api/sessions/:id/recent
 *   ccm.session_liveness — wraps GET /api/sessions/:id/liveness
 *
 * Auth + rate-limit: same opt-in as /api/* (CCM_AUTH=required / CCM_RATE_LIMIT=on).
 *
 * JSON-RPC 2.0 error codes:
 *   -32700 parse error
 *   -32600 invalid request
 *   -32601 method not found
 *   -32602 invalid params
 *   -32603 internal error
 */

import type { Hono } from 'hono'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { desc, eq } from 'drizzle-orm'
import { sessions, toolCalls } from '../db/schema.js'

// ─── JSON-RPC 2.0 types ───────────────────────────────────────────────────────

interface JsonRpcRequest {
  jsonrpc: '2.0'
  id: string | number | null
  method: string
  params?: unknown
}

interface JsonRpcSuccess {
  jsonrpc: '2.0'
  id: string | number | null
  result: unknown
}

interface JsonRpcError {
  jsonrpc: '2.0'
  id: string | number | null
  error: { code: number; message: string; data?: unknown }
}

const PARSE_ERROR = -32700
const INVALID_REQUEST = -32600
const METHOD_NOT_FOUND = -32601
const INVALID_PARAMS = -32602
const INTERNAL_ERROR = -32603

function ok(id: string | number | null, result: unknown): JsonRpcSuccess {
  return { jsonrpc: '2.0', id, result }
}

function err(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown,
): JsonRpcError {
  return { jsonrpc: '2.0', id, error: { code, message, ...(data !== undefined ? { data } : {}) } }
}

// ─── MCP tool definitions ─────────────────────────────────────────────────────

const MCP_TOOLS = [
  {
    name: 'ccm.active_agents',
    description:
      'List active CCM agent sessions for a project directory. Returns sessions with recent tool activity (last 30 min).',
    inputSchema: {
      type: 'object' as const,
      properties: {
        cwd: {
          type: 'string',
          description: 'Project directory path to filter sessions by (optional)',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'ccm.session_recent',
    description:
      'Get the last N tool calls for a CCM session. Useful for understanding recent activity.',
    inputSchema: {
      type: 'object' as const,
      required: ['sessionId'] as const,
      properties: {
        sessionId: { type: 'string', description: 'CCM session ID' },
        limit: {
          type: 'number',
          description: 'Max number of tool calls to return (default 10, max 100)',
          minimum: 1,
          maximum: 100,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'ccm.session_liveness',
    description:
      'Get the liveness classification of a CCM session: active, idle, stuck, dead, or no-calls.',
    inputSchema: {
      type: 'object' as const,
      required: ['sessionId'] as const,
      properties: {
        sessionId: { type: 'string', description: 'CCM session ID' },
      },
      additionalProperties: false,
    },
  },
]

const TOOL_NAMES = new Set(MCP_TOOLS.map((t) => t.name))

// ─── Liveness classification (mirrors agents.ts) ──────────────────────────────

const ACTIVE_S = 30
const IDLE_S = 5 * 60
const STUCK_S = 30 * 60

function classifyLiveness(lastS: number | null) {
  if (lastS === null) return 'no-calls'
  if (lastS < ACTIVE_S) return 'active'
  if (lastS < IDLE_S) return 'idle'
  if (lastS < STUCK_S) return 'stuck'
  return 'dead'
}

// ─── Route ───────────────────────────────────────────────────────────────────

export function mountMcpRoutes(app: Hono): void {
  const auth = bearerAuth()
  const limit = rateLimit()

  app.post('/mcp', auth, limit, async (c) => {
    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      return c.json(err(null, PARSE_ERROR, 'Parse error'), 200)
    }

    // Validate JSON-RPC 2.0 envelope
    if (
      typeof body !== 'object' ||
      body === null ||
      (body as Record<string, unknown>)['jsonrpc'] !== '2.0' ||
      typeof (body as Record<string, unknown>)['method'] !== 'string'
    ) {
      const id = ((body as Record<string, unknown>)?.['id'] as string | number | null) ?? null
      return c.json(err(id, INVALID_REQUEST, 'Invalid JSON-RPC 2.0 request'), 200)
    }

    const req = body as JsonRpcRequest
    const { id, method, params } = req
    const db = c.get('db')

    // ── tools/list ────────────────────────────────────────────────────────────
    if (method === 'tools/list') {
      return c.json(ok(id, { tools: MCP_TOOLS }), 200)
    }

    // ── tools/call ────────────────────────────────────────────────────────────
    if (method === 'tools/call') {
      const p = params as Record<string, unknown> | undefined
      const toolName = typeof p?.['name'] === 'string' ? p['name'] : null
      const args =
        typeof p?.['arguments'] === 'object' && p['arguments'] !== null
          ? (p['arguments'] as Record<string, unknown>)
          : {}

      if (!toolName || !TOOL_NAMES.has(toolName)) {
        return c.json(err(id, METHOD_NOT_FOUND, `Tool not found: ${toolName}`), 200)
      }

      try {
        if (toolName === 'ccm.active_agents') {
          const cwd = typeof args['cwd'] === 'string' ? args['cwd'] : undefined
          const cutoffMs = Date.now() - STUCK_S * 1000
          const activeSessions = db
            .select({
              id: sessions.id,
              agentRole: sessions.agentRole,
              projectPath: sessions.projectPath,
              status: sessions.status,
            })
            .from(sessions)
            .where(eq(sessions.status, 'active'))
            .all()

          const result = []
          for (const session of activeSessions) {
            if (cwd && session.projectPath !== cwd) continue
            const lastCall = db
              .select({ createdAt: toolCalls.createdAt, toolName: toolCalls.toolName })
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
          result.sort((a, b) => a.lastCallAgoS - b.lastCallAgoS)
          return c.json(
            ok(id, { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] }),
            200,
          )
        }

        if (toolName === 'ccm.session_recent') {
          const sessionId = args['sessionId']
          if (typeof sessionId !== 'string' || !sessionId) {
            return c.json(err(id, INVALID_PARAMS, 'sessionId (string) required'), 200)
          }
          const n =
            typeof args['limit'] === 'number' ? Math.min(Math.max(1, args['limit']), 100) : 10
          const exists = db
            .select({ id: sessions.id })
            .from(sessions)
            .where(eq(sessions.id, sessionId))
            .get()
          if (!exists)
            return c.json(err(id, INVALID_PARAMS, `session '${sessionId}' not found`), 200)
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
            .where(eq(toolCalls.sessionId, sessionId))
            .orderBy(desc(toolCalls.createdAt))
            .limit(n)
            .all()
          return c.json(
            ok(id, { content: [{ type: 'text', text: JSON.stringify(calls, null, 2) }] }),
            200,
          )
        }

        if (toolName === 'ccm.session_liveness') {
          const sessionId = args['sessionId']
          if (typeof sessionId !== 'string' || !sessionId) {
            return c.json(err(id, INVALID_PARAMS, 'sessionId (string) required'), 200)
          }
          const session = db.select().from(sessions).where(eq(sessions.id, sessionId)).get()
          if (!session)
            return c.json(err(id, INVALID_PARAMS, `session '${sessionId}' not found`), 200)
          const lastCall = db
            .select({ createdAt: toolCalls.createdAt, toolName: toolCalls.toolName })
            .from(toolCalls)
            .where(eq(toolCalls.sessionId, sessionId))
            .orderBy(desc(toolCalls.createdAt))
            .limit(1)
            .get()
          const lastCallAgoS = lastCall
            ? Math.round((Date.now() - lastCall.createdAt) / 1000)
            : null
          const liveness = classifyLiveness(lastCallAgoS)
          const result = {
            sessionId,
            agentRole: session.agentRole ?? 'unknown',
            status: liveness,
            lastCallAgoS,
            lastTool: lastCall?.toolName ?? null,
          }
          return c.json(
            ok(id, { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] }),
            200,
          )
        }
      } catch (e) {
        return c.json(
          err(
            id,
            INTERNAL_ERROR,
            `Tool execution error: ${e instanceof Error ? e.message : String(e)}`,
          ),
          200,
        )
      }
    }

    // Unknown method
    return c.json(err(id, METHOD_NOT_FOUND, `Method not found: ${method}`), 200)
  })
}
