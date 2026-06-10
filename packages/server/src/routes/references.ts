/**
 * Sprint 35 T35-5 — Reference graph REST endpoints.
 *
 * GET /api/references?to_kind=&to_id=   → refs pointing TO an entity
 * GET /api/references?from_kind=&from_id= → refs pointing FROM an entity
 * (one direction per request; 422 if neither pair provided)
 *
 * Auth + rate-limit: Sprint 15B opt-in pattern.
 */

import type { Hono } from 'hono'
import { z } from 'zod'
import { RefKindZ } from '../references/types.js'
import { getRefsFrom, getRefsTo } from '../references/store.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'

const RefsQuery = z.object({
  to_kind: RefKindZ.optional(),
  to_id: z.string().min(1).optional(),
  from_kind: RefKindZ.optional(),
  from_id: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
})

export function mountReferencesRoutes(app: Hono): void {
  const auth = bearerAuth()
  const limiter = rateLimit()

  app.get('/api/references', auth, limiter, validateRequest('query', RefsQuery), (c) => {
    const q = getValidated<z.infer<typeof RefsQuery>>(c, 'query')
    const db = c.get('db')

    // Must provide either (to_kind + to_id) or (from_kind + from_id)
    if (q.to_kind && q.to_id) {
      const result = getRefsTo(db, q.to_kind, q.to_id, {
        limit: q.limit,
        offset: q.offset,
      })
      return c.json({ success: true as const, data: result })
    }

    if (q.from_kind && q.from_id) {
      const result = getRefsFrom(db, q.from_kind, q.from_id, {
        limit: q.limit,
        offset: q.offset,
      })
      return c.json({ success: true as const, data: result })
    }

    return c.json(
      {
        success: false as const,
        error: {
          code: 'validation_failed' as const,
          message: 'Provide either (to_kind + to_id) or (from_kind + from_id) query parameters',
        },
      },
      422,
    )
  })
}
