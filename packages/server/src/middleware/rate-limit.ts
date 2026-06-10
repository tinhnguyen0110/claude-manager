// Rate-limit middleware — Sprint 4 / T22, relaxed Sprint 8B.
// Sprint 15B T15B-A2 (CEO catch §11 over-engineering removal):
//   Rate limiting is now OPT-IN via `CCM_RATE_LIMIT=on` env var.
//   Default: OFF — no rate limiting for loopback single-user tool.
//   Rationale: single-user tool on 127.0.0.1 has no external threat model.
//   Users who want rate protection (docker/remote) set CCM_RATE_LIMIT=on.
//
// In-memory token bucket per source IP.
//
// Sprint 8B raised the default from 60 req/min to 1000 req/min after dogfood
// found the original limit was actively harmful for v0.1 single-user dev:
//   - A single dashboard initial load fires ~10-20 GETs across screens
//   - SSE invalidation triggers React Query refetches every few seconds
//   - With 60/min, normal use hit 429 within 30s, causing silent data drops
//
// Production multi-user deployments (Sprint 13+) should swap to Redis +
// per-route caps (read high, write low). The store is process-global so
// multiple `rateLimit()` instances share it; tests pass an isolated
// `store` map for determinism.

import type { MiddlewareHandler } from 'hono'
import { HTTPException } from 'hono/http-exception'

interface Bucket {
  count: number
  resetAt: number
}

const DEFAULT_STORE: Map<string, Bucket> = new Map()

export interface RateLimitOptions {
  /**
   * Requests per window. Default 1000 (Sprint 8B; was 60 in Sprint 4).
   * Tests that exercise 429 behaviour pass a smaller cap explicitly.
   */
  max?: number
  /** Window length in ms. Default 60_000 (1 minute). */
  windowMs?: number
  /** Custom store — primarily for tests (isolation between cases). */
  store?: Map<string, Bucket>
}

/** Returns true when rate limiting is active. Set CCM_RATE_LIMIT=on to enable. */
export function isRateLimitEnabled(): boolean {
  return process.env['CCM_RATE_LIMIT'] === 'on'
}

export function rateLimit(opts: RateLimitOptions = {}): MiddlewareHandler {
  const max = opts.max ?? 1000
  const windowMs = opts.windowMs ?? 60_000
  const store = opts.store ?? DEFAULT_STORE

  return async (c, next) => {
    // Opt-in rate limiting: skip if CCM_RATE_LIMIT !== 'on'
    if (!isRateLimitEnabled() && !opts.store) {
      // opts.store check: tests pass isolated store to exercise 429 behaviour;
      // those tests should still run even without CCM_RATE_LIMIT=on.
      await next()
      return
    }
    const ip = clientIp(c)
    const now = Date.now()
    const bucket = store.get(ip)
    if (!bucket || bucket.resetAt <= now) {
      store.set(ip, { count: 1, resetAt: now + windowMs })
    } else if (bucket.count >= max) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
      c.header('Retry-After', String(retryAfter))
      throw new HTTPException(429, { message: 'rate limit exceeded' })
    } else {
      bucket.count += 1
    }
    await next()
  }
}

function clientIp(c: Parameters<MiddlewareHandler>[0]): string {
  // Honour a forwarded header if present (for future reverse-proxy deploys),
  // otherwise treat the connection as loopback.
  const fwd = c.req.header('x-forwarded-for')
  if (fwd) {
    const first = fwd.split(',')[0]?.trim()
    if (first) return first
  }
  return c.req.header('x-real-ip') ?? 'local'
}

/** Reset every bucket — exported for tests that share the default store. */
export function clearRateLimitStore(): void {
  DEFAULT_STORE.clear()
}
