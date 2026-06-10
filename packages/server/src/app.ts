// CCM Hono app factory — Sprint 4 / T20.
//
// Returns a fully-configured Hono instance. Dependencies (DB, logger,
// broadcaster) are injected so tests can pass an in-memory DB and a silent
// logger without spawning the real boot pipeline.
//
// The factory does NOT call `Bun.serve` — that lives in server.ts. Tests
// drive the app via `app.request(...)` (Hono's WHATWG-Fetch test harness).

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { CcmDb } from './db/index.js'
import type { CcmLogger } from './logging.js'
import { bodyLimit, DEFAULT_MAX_BYTES } from './middleware/body-limit.js'
import { errorHandler } from './middleware/error-handler.js'
import { requestId } from './middleware/request-id.js'
import { requestLogger } from './middleware/request-logger.js'
import { mountTracingRoutes } from './tracing/routes.js'
import { mountAnalyticsRoutes } from './routes/analytics.js'
import { mountConfigRoutes } from './routes/config.js'
import { mountHookManagementRoutes } from './routes/hooks-mgmt.js'
import { mountProviderRoutes } from './routes/providers.js'
import { mountSessionRoutes } from './routes/sessions.js'
import { mountAgentRoutes } from './routes/agents.js'
import { mountAgentFilesRoutes } from './routes/agent-files.js'
import { mountSkillFilesRoutes } from './routes/skill-files.js'
import { mountMcpRoutes } from './routes/mcp.js'
import { mountMcpServersRoutes } from './routes/mcp-servers.js'
import { mountPluginsRoutes } from './routes/plugins.js'
import { mountStatusLineRoutes } from './routes/status-line.js'
import { mountRulesRoutes } from './routes/rules.js'
import { mountReferencesRoutes } from './routes/references.js'
import { mountConversationsRoutes } from './routes/conversations.js'
import { mountProjectsRoutes } from './routes/projects.js'
import { mountSettingsRoutes } from './routes/settings.js'
import { mountSseRoutes } from './routes/sse.js'
import { Broadcaster } from './sse/broadcaster.js'

export const SERVER_VERSION = '0.2.0-rc1'

/** Tracing pipeline diagnostics — populated by server.ts after catchup + watcher start. */
export interface TracingState {
  catchupCompletedAt: number | null
  watcherDiagnostics: () => { active: string[]; passive: string[]; cursors: number }
}

declare module 'hono' {
  interface ContextVariableMap {
    db: CcmDb
    broadcaster: SseBroadcaster
    bootTimeMs: number
    tracingState: TracingState | null
  }
}

/**
 * Minimal SSE broadcaster contract. Real implementation lands in T23; for
 * Sprint 4.1 we expose a no-op that swallows publishes. Routes that need to
 * publish events (hook receivers, settings PUT) call `broadcaster.publish`
 * unconditionally — the `noop` broadcaster makes that safe before T23 ships.
 */
export interface SseBroadcaster {
  publish(event: { type: string; atMs: number; sessionId?: string; payload?: unknown }): void
}

export const NOOP_BROADCASTER: SseBroadcaster = {
  publish: () => undefined,
}

export interface CreateAppOpts {
  db: CcmDb
  logger: CcmLogger
  /** Defaults to a no-op broadcaster — real implementation arrives in T23. */
  broadcaster?: SseBroadcaster
  /** Tracing pipeline state — populated after catchup + watcher start in server.ts. */
  tracingState?: TracingState | null
  /** Override max body size (1MiB by default). Used by tests to force 413. */
  maxBodyBytes?: number
  /** Boot epoch ms — `/health` reports `Date.now() - bootTimeMs` as uptime. */
  bootTimeMs?: number
  /**
   * Initial CCM server config for `/api/config`. Defaults to local-loopback
   * 127.0.0.1:3456 with `standard` log level + 30-day retention.
   */
  serverConfig?: {
    port: number
    host: string
    logLevel: 'minimal' | 'standard' | 'full'
    dataRetentionDays: number
    dbPath: string
  }
  /** Settings-IO scope overrides (test isolation). */
  settingsCwd?: string
  settingsHome?: string
  /**
   * Sprint 45 — when `false`, skip mounting the dashboard SPA catch-all.
   * Tests rely on this so per-route `app.get('/whatever', ...)` registrations
   * after `createApp(...)` aren't shadowed by the SPA fallback `*` route.
   * Default: true (production / Docker / source dev all want SPA serving).
   */
  serveDashboard?: boolean
  /**
   * Auth token exposed at GET /api/_internal/auth-token for the dashboard
   * to fetch at boot. v1 server is loopback-only so this isn't a security
   * regression (any local process can read ~/.ccm/data/auth-token directly).
   * Sprint 13 will replace this with proper auth + token rotation.
   */
  internalAuthToken?: string
  /**
   * Sprint 89 T89-BE-3: parser health endpoint.
   * Watcher handle injected after startWatcher resolves.
   * Set lazily — app is created before watcher starts.
   */
  watcherHealthFn?: () => {
    lastParseAt: number | null
    watchedDirsCount: number
    cursorsCount: number
    isStale: boolean
  }
}

export function createApp(opts: CreateAppOpts): Hono {
  const app = new Hono()
  const broadcaster = opts.broadcaster ?? NOOP_BROADCASTER
  const bootTimeMs = opts.bootTimeMs ?? Date.now()

  // ─── CORS — dashboard runs on different localhost port ──────────────────
  // Dashboard dev: localhost:5173 (vite); Storybook: 6006; CCM server: 3456.
  // All localhost origins are allowed in v1 (loopback-only single-user app).
  // Production deployment beyond localhost would need stricter origin policy.
  app.use(
    '*',
    cors({
      origin: (origin) => {
        if (!origin) return origin // same-origin requests
        // Allow any localhost / 127.0.0.1 origin (any port, http/https)
        if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin
        return null
      },
      allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Authorization', 'Content-Type', 'Last-Event-ID'],
      credentials: true,
      maxAge: 600,
    }),
  )

  // ─── Security headers (Sprint 15A T15A-2 + Sprint 45 SPA-aware) ─────────
  // Applied to all responses. Sprint 45 splits CSP by route:
  //   - /api/* + /health: strict default-src 'none' (no HTML rendering)
  //   - /assets/* + SPA fallback: relaxed for self-served bundle + Google Fonts
  app.use('*', async (c, next) => {
    await next()
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('X-Frame-Options', 'DENY')
    c.header('Referrer-Policy', 'no-referrer')
    const path = c.req.path
    if (path.startsWith('/api/') || path === '/health') {
      // Strict CSP for JSON API
      c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
    } else {
      // SPA-friendly CSP: same-origin scripts/styles + Google Fonts (template uses these)
      c.header(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' https://fonts.gstatic.com data:",
          "img-src 'self' data:",
          // SSE + API on same origin
          "connect-src 'self'",
          "frame-ancestors 'none'",
          "base-uri 'self'",
        ].join('; '),
      )
    }
  })

  // ─── Per-request context plumbing ────────────────────────────────────────
  app.use('*', async (c, next) => {
    c.set('db', opts.db)
    c.set('broadcaster', broadcaster)
    c.set('bootTimeMs', bootTimeMs)
    c.set('tracingState', opts.tracingState ?? null)
    await next()
  })

  // Order matters: request-id → logger child → body-limit → routes.
  app.use('*', requestId())
  app.use('*', requestLogger(opts.logger))
  app.use('*', bodyLimit(opts.maxBodyBytes ?? DEFAULT_MAX_BYTES))

  // ─── Routes ──────────────────────────────────────────────────────────────
  app.get('/health', (c) => {
    const uptimeMs = Math.max(0, Date.now() - c.get('bootTimeMs'))
    return c.json({
      success: true as const,
      data: {
        status: 'ok' as const,
        version: SERVER_VERSION,
        uptimeMs,
      },
    })
  })

  // Internal: dashboard fetches its bearer token at boot. Loopback-only in v1
  // (any process on this machine can already read ~/.ccm/data/auth-token, so
  // exposing via HTTP doesn't widen the trust boundary). Sprint 13 hardens
  // with proper token storage + rotation; for v0.1 dogfood this lets the
  // dashboard authenticate against /api/* and /sse without manual setup.
  app.get('/api/_internal/auth-token', (c) => {
    const token = opts.internalAuthToken ?? null
    if (!token) {
      return c.json(
        {
          success: false as const,
          error: {
            code: 'not_found' as const,
            message: 'auth token not configured on this server instance',
          },
        },
        404,
      )
    }
    return c.json({
      success: true as const,
      data: { token },
    })
  })

  // Sprint 89 T89-BE-3: parser health endpoint.
  // Returns last parse time, watcher stats, stale indicator.
  // Useful for Dashboard health bar + debugging parser issues.
  app.get('/api/_internal/parser-health', (c) => {
    if (!opts.watcherHealthFn) {
      return c.json({
        success: true as const,
        data: {
          lastParseAt: null,
          watchedDirsCount: 0,
          cursorsCount: 0,
          isStale: false,
          status: 'watcher_not_ready',
        },
      })
    }
    const health = opts.watcherHealthFn()
    return c.json({
      success: true as const,
      data: { ...health, status: health.isStale ? 'stale' : 'ok' },
    })
  })

  mountTracingRoutes(app)
  mountAgentRoutes(app)
  mountAgentFilesRoutes(app, {
    ...(opts.settingsCwd !== undefined ? { cwd: opts.settingsCwd } : {}),
    ...(opts.settingsHome !== undefined ? { home: opts.settingsHome } : {}),
  })
  mountSkillFilesRoutes(app, {
    ...(opts.settingsCwd !== undefined ? { cwd: opts.settingsCwd } : {}),
    ...(opts.settingsHome !== undefined ? { home: opts.settingsHome } : {}),
  })
  mountMcpRoutes(app)
  mountMcpServersRoutes(app, {
    ...(opts.settingsCwd !== undefined ? { cwd: opts.settingsCwd } : {}),
    ...(opts.settingsHome !== undefined ? { home: opts.settingsHome } : {}),
  })
  mountPluginsRoutes(app, {
    ...(opts.settingsCwd !== undefined ? { cwd: opts.settingsCwd } : {}),
    ...(opts.settingsHome !== undefined ? { home: opts.settingsHome } : {}),
  })
  mountStatusLineRoutes(app, {
    ...(opts.settingsCwd !== undefined ? { cwd: opts.settingsCwd } : {}),
    ...(opts.settingsHome !== undefined ? { home: opts.settingsHome } : {}),
  })
  mountRulesRoutes(app)
  mountReferencesRoutes(app)
  mountConversationsRoutes(app)
  mountProjectsRoutes(app)
  // Sprint 8E: mountHookRoutes removed — hook receivers replaced by tracing pipeline
  mountSessionRoutes(app)
  mountHookManagementRoutes(app, {
    ...(opts.settingsCwd !== undefined ? { cwd: opts.settingsCwd } : {}),
    ...(opts.settingsHome !== undefined ? { home: opts.settingsHome } : {}),
  })
  mountAnalyticsRoutes(app)
  mountSettingsRoutes(app, {
    ...(opts.settingsCwd !== undefined ? { cwd: opts.settingsCwd } : {}),
    ...(opts.settingsHome !== undefined ? { home: opts.settingsHome } : {}),
  })
  mountProviderRoutes(app, {
    ...(opts.settingsHome !== undefined ? { home: opts.settingsHome } : {}),
    ...(opts.settingsCwd !== undefined ? { cwd: opts.settingsCwd } : {}),
  })
  mountConfigRoutes(app, {
    initial: opts.serverConfig ?? {
      port: 3456,
      host: '127.0.0.1',
      logLevel: 'standard',
      dataRetentionDays: 30,
      dbPath: ':memory:',
    },
  })

  // SSE only mounts when a real Broadcaster is supplied. The default
  // NOOP_BROADCASTER cannot back a long-lived stream (no subscribe API), so
  // we skip the route in that case — useful for tests that don't exercise
  // SSE and don't want to leak a heartbeat timer.
  if (broadcaster instanceof Broadcaster) {
    mountSseRoutes(app, { broadcaster })
  }

  // ─── Sprint 45: serve dashboard static (single-port deployment) ──────────
  // Resolves dashboard/dist relative to common deploy layouts. Skips entirely
  // if dist/ doesn't exist OR opts.serveDashboard === false (test isolation).
  if (opts.serveDashboard !== false) {
    mountDashboardStatic(app, opts.logger)
  }

  // ─── Error handler (last so it sees errors from every layer) ─────────────
  app.onError(errorHandler(opts.logger))

  return app
}

/**
 * Sprint 45: serve dashboard SPA from /app/packages/dashboard/dist (Docker)
 * or relative repo path (source dev). No-op when dist not built.
 */
function mountDashboardStatic(app: Hono, logger: CcmLogger | undefined): void {
  // Try a few candidate dist paths; pick first that exists.
  // 1. Container layout: /app/packages/dashboard/dist
  // 2. Source dev from server cwd: ../../packages/dashboard/dist or ../dashboard/dist
  // 3. Env override: CCM_DASHBOARD_DIST
  const cwd = process.cwd()
  const candidates = [
    process.env['CCM_DASHBOARD_DIST'],
    join(cwd, 'packages', 'dashboard', 'dist'),
    join(cwd, '..', 'dashboard', 'dist'),
    join(cwd, 'dashboard', 'dist'),
  ].filter((p): p is string => typeof p === 'string' && p.length > 0)

  let distPath: string | null = null
  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'index.html'))) {
      distPath = candidate
      break
    }
  }

  if (!distPath) {
    logger?.info('dashboard dist/ not found — skipping static serve (dev mode OK)')
    return
  }

  logger?.info({ distPath }, 'mounting dashboard static at /')

  // Serve assets with proper content types via Bun's file API
  app.get('/assets/*', async (c) => {
    const file = Bun.file(join(distPath!, c.req.path))
    if (!(await file.exists())) return c.text('Not found', 404)
    const headers = new Headers()
    if (c.req.path.endsWith('.js')) headers.set('content-type', 'application/javascript')
    else if (c.req.path.endsWith('.css')) headers.set('content-type', 'text/css')
    else if (c.req.path.endsWith('.svg')) headers.set('content-type', 'image/svg+xml')
    headers.set('cache-control', 'public, max-age=31536000, immutable')
    return new Response(file.stream(), { headers })
  })

  // Other static at root (favicon.ico etc.)
  app.get('/favicon.ico', async (c) => {
    const file = Bun.file(join(distPath!, 'favicon.ico'))
    if (!(await file.exists())) return c.text('Not found', 404)
    return new Response(file.stream(), { headers: { 'content-type': 'image/x-icon' } })
  })

  // SPA fallback: any non-/api/ path → index.html (React Router takes over)
  app.get('*', async (c) => {
    if (c.req.path.startsWith('/api/') || c.req.path.startsWith('/health')) {
      return c.text('Not found', 404)
    }
    const file = Bun.file(join(distPath!, 'index.html'))
    return new Response(file.stream(), {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-cache',
      },
    })
  })
}
