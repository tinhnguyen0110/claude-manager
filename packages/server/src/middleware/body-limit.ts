// JSON body-limit middleware — Sprint 4 / T20.
// 1MB cap by default (per spec — settings.json files reach ~100KB; we want
// ~10x headroom but no more). On overflow we throw `HTTPException(413)`,
// which the error-handler maps to the canonical envelope.

import { bodyLimit as honoBodyLimit } from 'hono/body-limit'
import type { MiddlewareHandler } from 'hono'

export const DEFAULT_MAX_BYTES = 1024 * 1024 // 1 MiB

export function bodyLimit(maxBytes: number = DEFAULT_MAX_BYTES): MiddlewareHandler {
  return honoBodyLimit({
    maxSize: maxBytes,
    onError: (c) => {
      return c.json(
        {
          success: false as const,
          error: {
            code: 'payload_too_large',
            message: `Request body exceeds the ${maxBytes}-byte limit`,
          },
        },
        413,
      )
    },
  })
}
