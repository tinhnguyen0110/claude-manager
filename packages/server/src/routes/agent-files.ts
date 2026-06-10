/**
 * Sprint 19 T19-2 — Agent file manager REST endpoints.
 *
 * NOTE: These endpoints are SEPARATE from `routes/agents.ts` (live observability).
 *   routes/agents.ts  → /api/agents/active, /api/sessions/:id/recent, /api/sessions/:id/liveness
 *   routes/agent-files.ts → /api/agents/files/* (CRUD for .claude/agents/*.md)
 *
 * Endpoints:
 *   GET    /api/agents/files?scope=project|user|all
 *   GET    /api/agents/files/:scope/:name
 *   PUT    /api/agents/files/:scope/:name   (body: {description, model?, ..., body})
 *   DELETE /api/agents/files/:scope/:name
 *
 * Security:
 *   - :name validated with /^[a-zA-Z0-9_-]+$/ BEFORE any business logic
 *   - DELETE architect → 403
 *   - Auth + rate-limit: Sprint 15B opt-in pattern
 */

import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import {
  AgentProtectedError,
  deleteAgent,
  isValidAgentName,
  listAgents,
  readAgent,
  writeAgent,
  type AgentPathOpts,
} from '../agents/file-io.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'

// ─── Schemas ──────────────────────────────────────────────────────────────────

const ScopeEnum = z.enum(['project', 'user', 'all'])
const ScopeRwEnum = z.enum(['project', 'user']) // 'all' is read-only aggregate

const ListQuery = z.object({
  scope: ScopeEnum.default('project'),
})

const PutBody = z.object({
  /** name is taken from :name URL param — not accepted in body to prevent mismatch */
  description: z.string().min(1, 'description is required and must be non-empty').max(65536),
  model: z.string().max(256).optional(),
  memory: z.string().max(64).optional(),
  color: z.string().max(64).optional(),
  tools: z.array(z.string().max(256)).optional(),
  permissionMode: z.string().max(64).optional(),
  maxTurns: z.number().int().positive().optional(),
  /** Body markdown after frontmatter */
  body: z.string().max(1_048_576).default(''),
})

// ─── Name safety guard ────────────────────────────────────────────────────────

/**
 * Validate :name param is safe. Must be checked BEFORE any business logic
 * (architect-protect, path resolution) to prevent traversal reaching those checks.
 * Returns 422 on invalid name.
 */
function requireSafeName(name: string) {
  if (!isValidAgentName(name)) {
    throw new HTTPException(422, {
      message: `Invalid agent name '${name}': must match /^[a-zA-Z0-9_-]+$/ (no slashes, dots, or path separators)`,
    })
  }
}

function requireSafeScope(scope: string): asserts scope is 'project' | 'user' {
  if (scope !== 'project' && scope !== 'user') {
    throw new HTTPException(422, {
      message: `Invalid scope '${scope}': must be 'project' or 'user'`,
    })
  }
}

// ─── Route mounting ───────────────────────────────────────────────────────────

export interface AgentFilesRouteOpts extends AgentPathOpts {
  /** Test isolation: settingsCwd for project-scope agent dir */
  cwd?: string
  /** Test isolation: settingsHome for user-scope agent dir */
  home?: string
}

export function mountAgentFilesRoutes(app: Hono, opts: AgentFilesRouteOpts = {}): void {
  const auth = bearerAuth()
  const limiter = rateLimit()
  const pathOpts: AgentPathOpts = {}
  if (opts.cwd !== undefined) pathOpts.cwd = opts.cwd
  if (opts.home !== undefined) pathOpts.home = opts.home

  // ── GET /api/agents/files?scope=project|user|all ────────────────────────────
  app.get('/api/agents/files', auth, limiter, validateRequest('query', ListQuery), (c) => {
    const { scope } = getValidated<z.infer<typeof ListQuery>>(c, 'query')
    const items = listAgents(scope, pathOpts)
    return c.json({ success: true as const, data: { items } })
  })

  // ── GET /api/agents/files/:scope/:name ──────────────────────────────────────
  app.get('/api/agents/files/:scope/:name', auth, limiter, (c) => {
    const { scope, name } = c.req.param() as { scope: string; name: string }
    requireSafeName(name)
    requireSafeScope(scope)
    try {
      const agent = readAgent(scope, name, pathOpts)
      return c.json({ success: true as const, data: agent })
    } catch (err) {
      const e = err as NodeJS.ErrnoException
      if (e.code === 'NOT_FOUND')
        throw new HTTPException(404, { message: `Agent '${name}' not found` })
      throw err
    }
  })

  // ── PUT /api/agents/files/:scope/:name ──────────────────────────────────────
  app.put(
    '/api/agents/files/:scope/:name',
    auth,
    limiter,
    validateRequest('json', PutBody),
    (c) => {
      const { scope, name } = c.req.param() as { scope: string; name: string }
      requireSafeName(name)
      requireSafeScope(scope)

      const input = getValidated<z.infer<typeof PutBody>>(c, 'json')

      // Build meta from URL name + body fields
      const meta = {
        name, // from URL — authoritative
        description: input.description,
        ...(input.model !== undefined ? { model: input.model } : {}),
        ...(input.memory !== undefined ? { memory: input.memory } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.tools !== undefined ? { tools: input.tools } : {}),
        ...(input.permissionMode !== undefined ? { permissionMode: input.permissionMode } : {}),
        ...(input.maxTurns !== undefined ? { maxTurns: input.maxTurns } : {}),
      }

      writeAgent(scope, name, meta, input.body, pathOpts)

      // Read back to return the persisted state
      const agent = readAgent(scope, name, pathOpts)
      return c.json({ success: true as const, data: agent })
    },
  )

  // ── DELETE /api/agents/files/:scope/:name ───────────────────────────────────
  app.delete('/api/agents/files/:scope/:name', auth, limiter, (c) => {
    const { scope, name } = c.req.param() as { scope: string; name: string }
    requireSafeName(name)
    requireSafeScope(scope)
    try {
      deleteAgent(scope, name, pathOpts)
      return c.json({ success: true as const, data: { deleted: true } })
    } catch (err) {
      if (err instanceof AgentProtectedError) {
        throw new HTTPException(403, { message: err.message })
      }
      const e = err as NodeJS.ErrnoException
      if (e.code === 'NOT_FOUND')
        throw new HTTPException(404, { message: `Agent '${name}' not found` })
      throw err
    }
  })
}
