// Bearer auth middleware — Sprint 4 / T22.
//
// Sprint 15B T15B-A1 (CEO catch §11 over-engineering removal):
//   Auth is now OPT-IN via `CCM_AUTH=required` env var.
//   Default: OFF — all requests pass through without auth check.
//   Rationale: CCM is a local loopback-only single-user tool (127.0.0.1:3456).
//   Mandatory auth in that context is friction without security benefit since
//   any local process can already read ~/.ccm/data/auth-token.
//   Users who want auth (e.g. docker/remote) set CCM_AUTH=required.
//
// DECISIONS.md entry: see docs/DECISIONS.md §T15B-A1
//
// Migration: existing ~/.ccm/data/auth-token files continue to work when
//   CCM_AUTH=required is set. Dashboard fetches token via GET /api/_internal/auth-token.

import type { MiddlewareHandler } from 'hono'
import { HTTPException } from 'hono/http-exception'

const BEARER_RE = /^Bearer\s+(\S.*)$/i

declare module 'hono' {
  interface ContextVariableMap {
    /**
     * The raw bearer token. Sprint 11/13 will populate a richer principal
     * object — for v1 we only know "the caller had a non-empty token".
     * Undefined when CCM_AUTH is not required (default).
     */
    bearerToken: string
  }
}

/**
 * Returns true when auth enforcement is active.
 * Set `CCM_AUTH=required` to require bearer tokens on all /api/* endpoints.
 * Default is OFF (loopback single-user dev tool).
 */
export function isAuthRequired(): boolean {
  return process.env['CCM_AUTH'] === 'required'
}

export function bearerAuth(): MiddlewareHandler {
  return async (c, next) => {
    // Opt-in auth: skip if CCM_AUTH !== 'required'
    if (!isAuthRequired()) {
      await next()
      return
    }
    const header = c.req.header('authorization')
    if (!header) {
      throw new HTTPException(401, { message: 'missing Authorization header' })
    }
    const match = BEARER_RE.exec(header)
    if (!match || !match[1] || match[1].trim().length === 0) {
      throw new HTTPException(401, { message: 'invalid bearer token' })
    }
    c.set('bearerToken', match[1].trim())
    await next()
  }
}
