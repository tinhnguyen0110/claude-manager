/**
 * Sprint 21 T21-2 — MCP Server Manager REST endpoints.
 *
 * NOTE: SEPARATE from Sprint 16 `/mcp` (JSON-RPC handler).
 *   /mcp        → Sprint 16 POST-only JSON-RPC 2.0
 *   /api/mcp/servers/* → Sprint 21 CRUD (this file)
 *
 * Endpoints:
 *   GET    /api/mcp/servers?scope=user|project|all
 *   GET    /api/mcp/servers/:scope/:name
 *   PUT    /api/mcp/servers/:scope/:name   (body: {type, command?, url?, args?, env?})
 *   DELETE /api/mcp/servers/:scope/:name   (403 for reserved names like 'ccm')
 *
 * Auth + rate-limit: Sprint 15B opt-in pattern.
 * Name safety: /^[a-zA-Z0-9_-]+$/ validated BEFORE any business logic.
 */

import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import {
  deleteMcpServer,
  getMcpServer,
  isReservedMcpName,
  isValidMcpName,
  listMcpServers,
  upsertMcpServer,
  type McpManagerOpts,
} from '../mcp-config/manager.js'
import { createMcpStatusChecker } from '../mcp-config/status-checker.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'

// ─── Schemas ──────────────────────────────────────────────────────────────────

const ScopeEnum = z.enum(['user', 'project', 'all'])

const ListQuery = z.object({
  scope: ScopeEnum.default('user'),
})

/**
 * Conditional validation: type=stdio requires command; type=http|sse requires url.
 */
const PutBody = z
  .object({
    type: z.enum(['stdio', 'http', 'sse']),
    command: z.string().min(1).max(2048).optional(),
    args: z.array(z.string().max(2048)).max(100).optional(),
    env: z.record(z.string(), z.string()).optional(),
    url: z.string().url().max(2048).optional(),
  })
  .refine(
    (d) => {
      if (d.type === 'stdio') return typeof d.command === 'string' && d.command.length > 0
      return true
    },
    { message: 'type=stdio requires a non-empty command field', path: ['command'] },
  )
  .refine(
    (d) => {
      if (d.type === 'http' || d.type === 'sse')
        return typeof d.url === 'string' && d.url.length > 0
      return true
    },
    { message: 'type=http|sse requires a non-empty url field', path: ['url'] },
  )

// ─── Name guard ───────────────────────────────────────────────────────────────

function requireSafeName(name: string): void {
  if (!isValidMcpName(name)) {
    throw new HTTPException(422, {
      message: `Invalid MCP server name '${name}': must match /^[a-zA-Z0-9_-]+$/ (no slashes, dots, or path separators)`,
    })
  }
}

function requireSafeScope(scope: string): asserts scope is 'user' | 'project' {
  if (scope !== 'user' && scope !== 'project') {
    throw new HTTPException(422, {
      message: `Invalid scope '${scope}': must be 'user' or 'project'`,
    })
  }
}

// ─── Route mounting ───────────────────────────────────────────────────────────

export interface McpServersRouteOpts extends McpManagerOpts {
  cwd?: string
  home?: string
}

export function mountMcpServersRoutes(app: Hono, opts: McpServersRouteOpts = {}): void {
  const auth = bearerAuth()
  const limiter = rateLimit()
  const managerOpts: McpManagerOpts = {}
  if (opts.cwd !== undefined) managerOpts.cwd = opts.cwd
  if (opts.home !== undefined) managerOpts.home = opts.home

  // Per-mount cache — closure-scoped so integration tests get a clean instance.
  const { checkStatus } = createMcpStatusChecker()

  // ── GET /api/mcp/servers?scope= ─────────────────────────────────────────────
  app.get('/api/mcp/servers', auth, limiter, validateRequest('query', ListQuery), async (c) => {
    const { scope } = getValidated<z.infer<typeof ListQuery>>(c, 'query')
    const items = await listMcpServers(scope, managerOpts)
    return c.json({ success: true as const, data: { items } })
  })

  // ── GET /api/mcp/servers/:scope/:name ────────────────────────────────────────
  app.get('/api/mcp/servers/:scope/:name', auth, limiter, async (c) => {
    const { scope, name } = c.req.param() as { scope: string; name: string }
    requireSafeName(name)
    requireSafeScope(scope)
    try {
      const entry = await getMcpServer(scope, name, managerOpts)
      return c.json({ success: true as const, data: entry })
    } catch (err) {
      const e = err as NodeJS.ErrnoException
      if (e.code === 'NOT_FOUND')
        throw new HTTPException(404, { message: `MCP server '${name}' not found` })
      throw err
    }
  })

  // ── PUT /api/mcp/servers/:scope/:name ────────────────────────────────────────
  app.put(
    '/api/mcp/servers/:scope/:name',
    auth,
    limiter,
    validateRequest('json', PutBody),
    async (c) => {
      const { scope, name } = c.req.param() as { scope: string; name: string }
      requireSafeName(name)
      requireSafeScope(scope)

      const input = getValidated<z.infer<typeof PutBody>>(c, 'json')
      const config = {
        type: input.type,
        ...(input.command !== undefined ? { command: input.command } : {}),
        ...(input.args !== undefined ? { args: input.args } : {}),
        ...(input.env !== undefined ? { env: input.env } : {}),
        ...(input.url !== undefined ? { url: input.url } : {}),
      }

      const entry = await upsertMcpServer(scope, name, config, managerOpts)
      return c.json({ success: true as const, data: entry })
    },
  )

  // ── DELETE /api/mcp/servers/:scope/:name ─────────────────────────────────────
  app.delete('/api/mcp/servers/:scope/:name', auth, limiter, async (c) => {
    const { scope, name } = c.req.param() as { scope: string; name: string }
    requireSafeName(name)
    requireSafeScope(scope)

    // Reserved name check BEFORE attempting delete (parallel to Sprint 19 architect protection)
    if (isReservedMcpName(name)) {
      throw new HTTPException(403, {
        message: `MCP server '${name}' is reserved and cannot be deleted`,
      })
    }

    try {
      await deleteMcpServer(scope, name, managerOpts)
      return c.json({ success: true as const, data: { deleted: true } })
    } catch (err) {
      const e = err as NodeJS.ErrnoException
      if (e.code === 'RESERVED') throw new HTTPException(403, { message: (err as Error).message })
      if (e.code === 'NOT_FOUND')
        throw new HTTPException(404, { message: `MCP server '${name}' not found` })
      throw err
    }
  })

  // ── GET /api/mcp/servers/:scope/:name/status ──────────────────────────────
  // Sprint 61E T61E-1 — live MCP connection status via JSON-RPC handshake.
  // Cached 30s per scope+name. Timeout 5s. Never crashes CCM server.
  app.get('/api/mcp/servers/:scope/:name/status', auth, limiter, async (c) => {
    const { scope, name } = c.req.param() as { scope: string; name: string }
    requireSafeName(name)
    requireSafeScope(scope)

    // Resolve config — 404 if not found
    let entry
    try {
      entry = await getMcpServer(scope, name, managerOpts)
    } catch (err) {
      const e = err as NodeJS.ErrnoException
      if (e.code === 'NOT_FOUND')
        throw new HTTPException(404, { message: `MCP server '${name}' not found` })
      throw err
    }

    // Run status check (wrapped — must not crash CCM server)
    try {
      const status = await checkStatus(entry)
      return c.json({ success: true as const, data: status })
    } catch (err) {
      // Fallback: return error status rather than 500
      return c.json({
        success: true as const,
        data: {
          status: 'error' as const,
          toolsCount: 0,
          latencyMs: null,
          errorMessage: `Status check failed: ${(err as Error).message}`,
          checkedAt: Date.now(),
        },
      })
    }
  })
}
