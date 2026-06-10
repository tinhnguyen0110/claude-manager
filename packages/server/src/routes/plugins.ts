/**
 * Sprint 22 T22-2 — Plugin + Marketplace Manager REST endpoints.
 *
 * Endpoints:
 *   GET    /api/plugins/marketplaces?scope=user|project|all
 *   PUT    /api/plugins/marketplaces/:scope/:name  body:{source:{type?,source?,repo}}
 *   DELETE /api/plugins/marketplaces/:scope/:name  (403 for built-in)
 *   GET    /api/plugins/installed?scope=user|project|all
 *   PUT    /api/plugins/installed/:scope/:key  body:{enabled:bool}
 *   DELETE /api/plugins/installed/:scope/:key
 *
 * Auth + rate-limit: Sprint 15B opt-in pattern.
 * Name safety: /^[a-zA-Z0-9_-]+$/ validated BEFORE any business logic.
 * Plugin key: <plugin>@<marketplace> — both parts must be safe names.
 */

import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import {
  deleteMarketplace,
  isReservedMarketplace,
  isValidMarketplaceName,
  isValidPluginKey,
  listInstalledPlugins,
  listMarketplaces,
  removePlugin,
  togglePlugin,
  upsertMarketplace,
  type PluginManagerOpts,
} from '../plugins/manager.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'

// ─── Schemas ──────────────────────────────────────────────────────────────────

const ScopeEnum = z.enum(['user', 'project', 'all'])
const ScopeQuery = z.object({ scope: ScopeEnum.default('user') })

const MarketplacePutBody = z.object({
  source: z
    .object({
      // Accept both 'type' (dispatch format) and 'source' (real Claude Code format)
      type: z.string().optional(),
      source: z.string().optional(),
      repo: z.string().min(1).max(512),
    })
    .passthrough(), // preserve any extra fields for round-trip safety
})

const PluginToggleBody = z.object({
  enabled: z.boolean(),
})

// ─── Guards ───────────────────────────────────────────────────────────────────

function requireSafeMarketplaceName(name: string): void {
  if (!isValidMarketplaceName(name)) {
    throw new HTTPException(422, {
      message: `Invalid marketplace name '${name}': must match /^[a-zA-Z0-9_-]+$/`,
    })
  }
}

function requireSafePluginKey(key: string): void {
  if (!isValidPluginKey(key)) {
    throw new HTTPException(422, {
      message: `Invalid plugin key '${key}': must be 'pluginName@marketplaceName' where both parts match /^[a-zA-Z0-9_-]+$/`,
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

export interface PluginsRouteOpts extends PluginManagerOpts {}

export function mountPluginsRoutes(app: Hono, opts: PluginsRouteOpts = {}): void {
  const auth = bearerAuth()
  const limiter = rateLimit()
  const mgOpts: PluginManagerOpts = {}
  if (opts.cwd !== undefined) mgOpts.cwd = opts.cwd
  if (opts.home !== undefined) mgOpts.home = opts.home

  // ── GET /api/plugins/marketplaces?scope= ──────────────────────────────────
  app.get(
    '/api/plugins/marketplaces',
    auth,
    limiter,
    validateRequest('query', ScopeQuery),
    async (c) => {
      const { scope } = getValidated<z.infer<typeof ScopeQuery>>(c, 'query')
      const items = await listMarketplaces(scope, mgOpts)
      return c.json({ success: true as const, data: { items } })
    },
  )

  // ── PUT /api/plugins/marketplaces/:scope/:name ─────────────────────────────
  app.put(
    '/api/plugins/marketplaces/:scope/:name',
    auth,
    limiter,
    validateRequest('json', MarketplacePutBody),
    async (c) => {
      const { scope, name } = c.req.param() as { scope: string; name: string }
      requireSafeMarketplaceName(name)
      requireSafeScope(scope)
      const { source } = getValidated<z.infer<typeof MarketplacePutBody>>(c, 'json')
      const mkt = await upsertMarketplace(
        scope,
        name,
        source as Parameters<typeof upsertMarketplace>[2],
        mgOpts,
      )
      return c.json({ success: true as const, data: mkt })
    },
  )

  // ── DELETE /api/plugins/marketplaces/:scope/:name ──────────────────────────
  app.delete('/api/plugins/marketplaces/:scope/:name', auth, limiter, async (c) => {
    const { scope, name } = c.req.param() as { scope: string; name: string }
    requireSafeMarketplaceName(name)
    requireSafeScope(scope)
    if (isReservedMarketplace(name)) {
      throw new HTTPException(403, {
        message: `Marketplace '${name}' is a built-in and cannot be deleted`,
      })
    }
    try {
      await deleteMarketplace(scope, name, mgOpts)
      return c.json({ success: true as const, data: { deleted: true } })
    } catch (err) {
      const e = err as NodeJS.ErrnoException
      if (e.code === 'RESERVED') throw new HTTPException(403, { message: (err as Error).message })
      if (e.code === 'NOT_FOUND')
        throw new HTTPException(404, { message: `Marketplace '${name}' not found` })
      throw err
    }
  })

  // ── GET /api/plugins/installed?scope= ─────────────────────────────────────
  app.get(
    '/api/plugins/installed',
    auth,
    limiter,
    validateRequest('query', ScopeQuery),
    async (c) => {
      const { scope } = getValidated<z.infer<typeof ScopeQuery>>(c, 'query')
      const items = await listInstalledPlugins(scope, mgOpts)
      return c.json({ success: true as const, data: { items } })
    },
  )

  // ── PUT /api/plugins/installed/:scope/:key ─────────────────────────────────
  app.put(
    '/api/plugins/installed/:scope/:key',
    auth,
    limiter,
    validateRequest('json', PluginToggleBody),
    async (c) => {
      const { scope, key } = c.req.param() as { scope: string; key: string }
      requireSafePluginKey(key)
      requireSafeScope(scope)
      const { enabled } = getValidated<z.infer<typeof PluginToggleBody>>(c, 'json')
      try {
        const plugin = await togglePlugin(scope, key, enabled, mgOpts)
        return c.json({ success: true as const, data: plugin })
      } catch (err) {
        const e = err as NodeJS.ErrnoException & { code?: string }
        if (e.code === 'MARKETPLACE_NOT_FOUND') {
          return c.json(
            {
              success: false as const,
              error: { code: 'validation_failed' as const, message: (err as Error).message },
            },
            422,
          )
        }
        throw err
      }
    },
  )

  // ── DELETE /api/plugins/installed/:scope/:key ──────────────────────────────
  app.delete('/api/plugins/installed/:scope/:key', auth, limiter, async (c) => {
    const { scope, key } = c.req.param() as { scope: string; key: string }
    requireSafePluginKey(key)
    requireSafeScope(scope)
    try {
      await removePlugin(scope, key, mgOpts)
      return c.json({ success: true as const, data: { deleted: true } })
    } catch (err) {
      const e = err as NodeJS.ErrnoException
      if (e.code === 'NOT_FOUND')
        throw new HTTPException(404, { message: `Plugin '${key}' not installed` })
      throw err
    }
  })
}
