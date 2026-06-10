// Hono validation middleware — auto-422 on Zod failure.
// Gate 1 contract: response body matches `ErrorEnvelope` from openapi.yaml.
//
// Sprint 8E: debug capture (captureFailedHookPayload) removed alongside hook receivers.

import type { Context, MiddlewareHandler } from 'hono'
import type { z } from 'zod'
import { validate, type FieldError } from '@ccm/contracts'

export type ValidationTarget = 'json' | 'query' | 'param'

interface ValidatedStore {
  json?: unknown
  query?: unknown
  param?: unknown
}

declare module 'hono' {
  interface ContextVariableMap {
    validated: ValidatedStore
  }
}

/** Build the canonical 422 response body. */
function buildErrorBody(target: ValidationTarget, fieldErrors: FieldError[]) {
  return {
    success: false as const,
    error: {
      code: 'validation_failed' as const,
      message: `Request ${target} failed validation`,
      fieldErrors,
    },
  }
}

/**
 * Read & validate the request body, query params, or path params against a
 * Zod schema. On success, attaches the parsed value to `c.var.validated[target]`
 * so handlers can pull it out type-safely. On failure, short-circuits with a
 * 422 + structured field errors.
 *
 * Pattern in route handler:
 *   app.post('/hooks/session-start',
 *     validateRequest('json', SessionStartPayload),
 *     (c) => { const body = getValidated<SessionStartPayload>(c, 'json'); ... })
 */
export function validateRequest<S extends z.ZodTypeAny>(
  target: ValidationTarget,
  schema: S,
): MiddlewareHandler {
  return async (c, next) => {
    let raw: unknown
    try {
      if (target === 'json') {
        raw = await readJsonBody(c)
      } else if (target === 'query') {
        raw = c.req.query()
      } else {
        raw = c.req.param()
      }
    } catch {
      return c.json(
        {
          success: false as const,
          error: {
            code: 'bad_request' as const,
            message: `Could not parse request ${target}`,
          },
        },
        400,
      )
    }

    // ADR-007 security: any `__proto__` key in the raw input is rejected at
    // the API boundary BEFORE Zod sees it. Zod's `safeParse` ultimately
    // produces a fresh object via spread/assign which invokes the
    // `__proto__` setter on `Object.prototype` and silently drops the key —
    // by the time downstream code looks for it, it's gone. This scan
    // matches the writer's behaviour at `validateUpdate` so the rejection
    // is consistent at every entry point.
    if (containsUnsafeKey(raw)) {
      return c.json(
        {
          success: false as const,
          error: {
            code: 'unsafe_key' as const,
            message: `'__proto__' as a key is not allowed (security: prototype pollution)`,
          },
        },
        422,
      )
    }

    const result = validate(schema, raw)
    if (!result.success) {
      return c.json(buildErrorBody(target, result.fieldErrors), 422)
    }

    const store = c.get('validated') ?? {}
    store[target] = result.data
    c.set('validated', store)
    await next()
    return
  }
}

/**
 * Recursive own-property walk for `__proto__` keys. Mirrors the helper in
 * the settings reader/writer so the rejection semantics match at every
 * boundary (HTTP body, settings.json file, programmatic API call).
 */
function containsUnsafeKey(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return false
  if (Array.isArray(value)) {
    for (const item of value) if (containsUnsafeKey(item)) return true
    return false
  }
  if (Object.hasOwn(value as Record<string, unknown>, '__proto__')) return true
  for (const child of Object.values(value as Record<string, unknown>)) {
    if (containsUnsafeKey(child)) return true
  }
  return false
}

/**
 * Type-safe accessor for the validated payload of a given target. Throws if
 * the corresponding `validateRequest()` middleware was not applied — this is
 * a programmer error, not a runtime input issue, so we surface it loudly.
 */
export function getValidated<T>(c: Context, target: ValidationTarget): T {
  const store = c.get('validated')
  if (!store || !(target in store)) {
    throw new Error(`validateRequest('${target}', schema) was not applied to this route`)
  }
  return store[target] as T
}

async function readJsonBody(c: Context): Promise<unknown> {
  const contentType = c.req.header('content-type') ?? ''
  // Accept missing/empty bodies as `{}` — schemas with all-optional fields
  // should still pass; required-field schemas will fail validation cleanly.
  if (!contentType.includes('application/json')) {
    const text = await c.req.text()
    if (text.trim() === '') return {}
    try {
      return JSON.parse(text)
    } catch {
      throw new Error('invalid json body')
    }
  }
  return await c.req.json()
}
