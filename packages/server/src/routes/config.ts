// CCM server self-config routes — Sprint 4 / T22.
//
// Sprint 4 stores the mutable subset in-memory; updates take effect on
// next restart (port/host bindings can't move on a running listener).
// Persistent CCM config (JSON file under `~/.ccm/data/ccm-config.json`)
// is a Sprint-13 concern when we add tray/auto-start.

import type { Context, Hono } from 'hono'
import { ServerConfigUpdate, type ServerConfigUpdate as ServerConfigUpdateT } from '@ccm/contracts'
import { SERVER_VERSION } from '../app.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'

interface MutableConfig {
  port: number
  host: string
  logLevel: 'minimal' | 'standard' | 'full'
  dataRetentionDays: number
  dbPath: string
}

function ok<T>(c: Context, data: T) {
  return c.json({ success: true as const, data })
}

export function mountConfigRoutes(app: Hono, opts: { initial: MutableConfig }): void {
  const auth = bearerAuth()
  const limit = rateLimit()
  const state: MutableConfig = { ...opts.initial }

  app.get('/api/config', auth, limit, (c) => {
    const memoryRssBytes = (() => {
      try {
        return process.memoryUsage().rss
      } catch {
        return undefined
      }
    })()
    const uptimeMs = Math.max(0, Date.now() - c.get('bootTimeMs'))
    return ok(c, {
      ...state,
      version: SERVER_VERSION,
      uptimeMs,
      eventsPerSec: 0,
      ...(memoryRssBytes !== undefined ? { memoryRssBytes } : {}),
    })
  })

  app.put('/api/config', auth, limit, validateRequest('json', ServerConfigUpdate), (c) => {
    const update = getValidated<ServerConfigUpdateT>(c, 'json')
    if (update.port !== undefined) state.port = update.port
    if (update.host !== undefined) state.host = update.host
    if (update.logLevel !== undefined) state.logLevel = update.logLevel
    if (update.dataRetentionDays !== undefined) state.dataRetentionDays = update.dataRetentionDays
    if (update.dbPath !== undefined) state.dbPath = update.dbPath
    return ok(c, {
      ...state,
      version: SERVER_VERSION,
      uptimeMs: Math.max(0, Date.now() - c.get('bootTimeMs')),
      eventsPerSec: 0,
      warning: 'config changes apply on next server restart',
    })
  })
}
