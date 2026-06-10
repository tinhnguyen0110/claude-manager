// Request-logger middleware — Sprint 4 / T20.
// Emits one structured log line per request with `{ method, path, status,
// durationMs, requestId }`. Errors thrown downstream are still logged
// (the error-handler middleware catches them and lets the response through).

import type { MiddlewareHandler } from 'hono'
import type { CcmLogger } from '../logging.js'

declare module 'hono' {
  interface ContextVariableMap {
    logger: CcmLogger
  }
}

export function requestLogger(baseLogger: CcmLogger): MiddlewareHandler {
  return async (c, next) => {
    const start = performance.now()
    // Bind the request-id (if already set by the upstream middleware) onto a
    // child logger so every downstream log line auto-includes it.
    const requestId = c.get('requestId') ?? 'no-request-id'
    const child = baseLogger.child({ requestId })
    c.set('logger', child)

    try {
      await next()
    } finally {
      const durationMs = Math.round(performance.now() - start)
      const status = c.res.status
      child.info(
        {
          req: { method: c.req.method, path: c.req.path },
          res: { status },
          durationMs,
        },
        'request',
      )
    }
  }
}
