// Request-ID middleware — Sprint 4 / T20.
// Assigns a UUID v4 to every request, exposes it via `c.var.requestId`, and
// echoes it back as the `X-Request-Id` response header. If the inbound
// request already carries `X-Request-Id` we honour the upstream value so
// the dashboard's correlation ID survives the proxy hop.

import type { MiddlewareHandler } from 'hono'

declare module 'hono' {
  interface ContextVariableMap {
    requestId: string
  }
}

const HEADER = 'x-request-id'

export function requestId(): MiddlewareHandler {
  return async (c, next) => {
    const inbound = c.req.header(HEADER)
    const id =
      inbound && inbound.length > 0 && inbound.length <= 128 ? inbound : crypto.randomUUID()
    c.set('requestId', id)
    c.header('X-Request-Id', id)
    await next()
  }
}
