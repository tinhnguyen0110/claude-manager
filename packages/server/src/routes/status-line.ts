/**
 * Sprint 23 T23-2 — Status Line Config REST endpoints.
 *
 * Endpoints:
 *   GET    /api/status-line?scope=user|project|all
 *   PUT    /api/status-line/:scope  body:{type,command?,padding?}
 *   DELETE /api/status-line/:scope  (sets statusLine to {type:'none'})
 *
 * Auth + rate-limit: Sprint 15B opt-in pattern.
 * Validation: type=command requires non-empty command; type=none rejects command field.
 */

import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import {
  clearStatusLine,
  getStatusLine,
  setStatusLine,
  type StatusLineManagerOpts,
} from '../status-line/manager.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'

// ─── Schemas ──────────────────────────────────────────────────────────────────

const ScopeEnum = z.enum(['user', 'project', 'all'])
const ScopeQuery = z.object({ scope: ScopeEnum.default('user') })

/**
 * Discriminated union with strict cross-field validation:
 * - type=command → command required, non-empty; padding optional 0–32
 * - type=none    → no command field accepted (422 if present)
 */
const PutBody = z
  .object({
    type: z.enum(['command', 'none']),
    command: z.string().optional(),
    padding: z.number().int().min(0).max(32).optional(),
  })
  .refine(
    (d) => {
      if (d.type === 'command') return typeof d.command === 'string' && d.command.length > 0
      return true
    },
    { message: 'type=command requires a non-empty command field', path: ['command'] },
  )
  .refine(
    (d) => {
      if (d.type === 'none') return d.command === undefined
      return true
    },
    { message: 'type=none must not include a command field', path: ['command'] },
  )

// ─── Scope guard ──────────────────────────────────────────────────────────────

function requireSafeScope(scope: string): asserts scope is 'user' | 'project' {
  if (scope !== 'user' && scope !== 'project') {
    throw new HTTPException(422, {
      message: `Invalid scope '${scope}': must be 'user' or 'project'`,
    })
  }
}

// ─── Route mounting ───────────────────────────────────────────────────────────

export interface StatusLineRouteOpts extends StatusLineManagerOpts {}

export function mountStatusLineRoutes(app: Hono, opts: StatusLineRouteOpts = {}): void {
  const auth = bearerAuth()
  const limiter = rateLimit()
  const mgOpts: StatusLineManagerOpts = {}
  if (opts.cwd !== undefined) mgOpts.cwd = opts.cwd
  if (opts.home !== undefined) mgOpts.home = opts.home

  // ── GET /api/status-line?scope= ───────────────────────────────────────────
  // For scope=all, returns array of {scope, config}. For single scope, returns {scope, config}.
  app.get('/api/status-line', auth, limiter, validateRequest('query', ScopeQuery), async (c) => {
    const { scope } = getValidated<z.infer<typeof ScopeQuery>>(c, 'query')

    if (scope === 'all') {
      const results = []
      for (const s of ['user', 'project'] as const) {
        try {
          const config = await getStatusLine(s, mgOpts)
          results.push({ scope: s, config })
        } catch {
          results.push({ scope: s, config: null })
        }
      }
      return c.json({ success: true as const, data: { items: results } })
    }

    const config = await getStatusLine(scope, mgOpts)
    return c.json({ success: true as const, data: { scope, config } })
  })

  // ── PUT /api/status-line/:scope ───────────────────────────────────────────
  app.put('/api/status-line/:scope', auth, limiter, validateRequest('json', PutBody), async (c) => {
    const { scope } = c.req.param() as { scope: string }
    requireSafeScope(scope)
    const input = getValidated<z.infer<typeof PutBody>>(c, 'json')

    const config =
      input.type === 'command'
        ? {
            type: 'command' as const,
            command: input.command!,
            ...(input.padding !== undefined ? { padding: input.padding } : {}),
          }
        : { type: 'none' as const }

    const saved = await setStatusLine(scope, config, mgOpts)
    return c.json({ success: true as const, data: saved })
  })

  // ── DELETE /api/status-line/:scope ────────────────────────────────────────
  app.delete('/api/status-line/:scope', auth, limiter, async (c) => {
    const { scope } = c.req.param() as { scope: string }
    requireSafeScope(scope)
    await clearStatusLine(scope, mgOpts)
    return c.json({ success: true as const, data: { cleared: true } })
  })
}
