// Lightweight HTTP client for talking to a running CCM server — Sprint 5 / T27.
//
// Carries the bearer token from `~/.ccm/data/auth-token` automatically.
// Returns a discriminated result so callers (status, doctor) can branch on
// connection failure vs auth failure vs success without try/catch noise.

import { loadAuthToken } from './auth-token.js'
import type { PathOverrides } from './paths.js'

export type ServerProbeResult =
  | { kind: 'ok'; status: number; body: unknown }
  | { kind: 'unreachable'; cause: string }
  | { kind: 'unauthenticated' }
  | { kind: 'error'; status: number; body: unknown }

export interface ServerClientOpts extends PathOverrides {
  /** Server origin, e.g. `http://127.0.0.1:3456`. */
  origin: string
  /** Override auth token (mostly for tests). */
  token?: string
  /** Per-request timeout (ms). Default 1000 — `status` should be snappy. */
  timeoutMs?: number
}

/**
 * Authenticated GET — for `/api/*` endpoints. Returns `unauthenticated`
 * when no local auth token is present (so the CLI can render "run `ccm
 * init`" instead of attempting a doomed request).
 */
export async function get(path: string, opts: ServerClientOpts): Promise<ServerProbeResult> {
  const tokenLookup: PathOverrides = {}
  if (opts.home !== undefined) tokenLookup.home = opts.home
  if (opts.dataDir !== undefined) tokenLookup.dataDir = opts.dataDir
  const token = opts.token ?? loadAuthToken(tokenLookup)
  if (!token) return { kind: 'unauthenticated' }
  return rawGet(path, opts, { Authorization: `Bearer ${token}` })
}

/**
 * Authenticated POST — for `/api/*` endpoints requiring a body.
 * Sprint 9: used by CLI hooks sync command.
 */
export async function post(
  path: string,
  body: unknown,
  opts: ServerClientOpts,
): Promise<ServerProbeResult> {
  const tokenLookup: PathOverrides = {}
  if (opts.home !== undefined) tokenLookup.home = opts.home
  if (opts.dataDir !== undefined) tokenLookup.dataDir = opts.dataDir
  const token = opts.token ?? loadAuthToken(tokenLookup)
  if (!token) return { kind: 'unauthenticated' }

  const url = new URL(path, opts.origin).toString()
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), opts.timeoutMs ?? 5000)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ac.signal,
    })
    let resBody: unknown
    try {
      resBody = await res.json()
    } catch {
      resBody = null
    }
    if (res.ok) return { kind: 'ok', status: res.status, body: resBody }
    if (res.status === 401) return { kind: 'unauthenticated' }
    return { kind: 'error', status: res.status, body: resBody }
  } catch (err) {
    return { kind: 'unreachable', cause: err instanceof Error ? err.message : String(err) }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Authenticated DELETE — for `/api/*` endpoints.
 * Sprint 9: used by CLI hooks remove command.
 * Name is `delete_` because `delete` is a reserved JS keyword.
 */
export async function delete_(path: string, opts: ServerClientOpts): Promise<ServerProbeResult> {
  const tokenLookup: PathOverrides = {}
  if (opts.home !== undefined) tokenLookup.home = opts.home
  if (opts.dataDir !== undefined) tokenLookup.dataDir = opts.dataDir
  const token = opts.token ?? loadAuthToken(tokenLookup)
  if (!token) return { kind: 'unauthenticated' }

  const url = new URL(path, opts.origin).toString()
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), opts.timeoutMs ?? 5000)
  try {
    const res = await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      signal: ac.signal,
    })
    let resBody: unknown
    try {
      resBody = await res.json()
    } catch {
      resBody = null
    }
    if (res.ok) return { kind: 'ok', status: res.status, body: resBody }
    if (res.status === 401) return { kind: 'unauthenticated' }
    return { kind: 'error', status: res.status, body: resBody }
  } catch (err) {
    return { kind: 'unreachable', cause: err instanceof Error ? err.message : String(err) }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Unauthenticated GET — for `/health` and `/sse` (the spec marks these
 * `security: []`). Returns `unreachable` on connection failure regardless
 * of whether a token is present.
 */
export async function getUnauthenticated(
  path: string,
  opts: ServerClientOpts,
): Promise<ServerProbeResult> {
  return rawGet(path, opts, {})
}

async function rawGet(
  path: string,
  opts: ServerClientOpts,
  headers: Record<string, string>,
): Promise<ServerProbeResult> {
  const url = new URL(path, opts.origin).toString()
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), opts.timeoutMs ?? 1000)
  try {
    const res = await fetch(url, { method: 'GET', headers, signal: ac.signal })
    let body: unknown
    try {
      body = await res.json()
    } catch {
      body = null
    }
    if (res.ok) return { kind: 'ok', status: res.status, body }
    if (res.status === 401) return { kind: 'unauthenticated' }
    return { kind: 'error', status: res.status, body }
  } catch (err) {
    return { kind: 'unreachable', cause: err instanceof Error ? err.message : String(err) }
  } finally {
    clearTimeout(timer)
  }
}
