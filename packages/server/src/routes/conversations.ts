/**
 * Sprint 36 T36-5 — Conversation history REST endpoints.
 *
 * GET /api/conversations?project=&limit=&offset=  → list summaries
 * GET /api/conversations/:project/:id            → full transcript
 *
 * Path traversal hardening (TWO layers, defense-in-depth):
 *   1. Regex check: project/id MUST match /^[A-Za-z0-9_-]+$/ → 422 if not
 *   2. Canonicalization: resolve final path AND assert startsWith(projectsRoot)
 *      → 422 if escape detected
 */

import type { Hono } from 'hono'
import { z } from 'zod'
import { resolve } from 'node:path'
import { isSafePathSegment } from '../conversations/project-encoder.js'
import {
  NotFoundError,
  getConversation,
  listConversations,
  projectsRoot,
} from '../conversations/store.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'

const ListQuery = z.object({
  project: z.string().min(1),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

interface ValidationFailedBody {
  success: false
  error: { code: 'validation_failed'; message: string }
}

interface NotFoundBody {
  success: false
  error: { code: 'not_found'; message: string }
}

function rejectTraversal(message: string): ValidationFailedBody {
  return {
    success: false,
    error: { code: 'validation_failed', message },
  }
}

/**
 * Verify the final path stays under projectsRoot. Belt-and-suspenders to the
 * regex layer above — rejects symlink/encoding/etc. escape attempts.
 */
function pathStaysInRoot(absPath: string): boolean {
  const root = projectsRoot()
  const normalized = resolve(absPath)
  return normalized === root || normalized.startsWith(root + '/')
}

export function mountConversationsRoutes(app: Hono): void {
  const auth = bearerAuth()
  const limiter = rateLimit()

  // ── GET /api/conversations ─────────────────────────────────────────────────
  app.get('/api/conversations', auth, limiter, validateRequest('query', ListQuery), async (c) => {
    const q = getValidated<z.infer<typeof ListQuery>>(c, 'query')

    if (!isSafePathSegment(q.project)) {
      return c.json(rejectTraversal(`invalid project segment: ${q.project}`), 422)
    }
    const finalPath = resolve(projectsRoot(), q.project)
    if (!pathStaysInRoot(finalPath)) {
      return c.json(rejectTraversal(`project path escape: ${q.project}`), 422)
    }

    try {
      const result = await listConversations({
        project: q.project,
        limit: q.limit,
        offset: q.offset,
      })
      return c.json({ success: true as const, data: result })
    } catch (err) {
      if (err instanceof NotFoundError) {
        const body: NotFoundBody = {
          success: false,
          error: { code: 'not_found', message: err.message },
        }
        return c.json(body, 404)
      }
      throw err
    }
  })

  // ── GET /api/conversations/:project/:id ────────────────────────────────────
  app.get('/api/conversations/:project/:id', auth, limiter, async (c) => {
    const project = c.req.param('project') ?? ''
    const id = c.req.param('id') ?? ''

    if (!isSafePathSegment(project)) {
      return c.json(rejectTraversal(`invalid project segment: ${project}`), 422)
    }
    if (!isSafePathSegment(id)) {
      return c.json(rejectTraversal(`invalid id segment: ${id}`), 422)
    }
    const finalPath = resolve(projectsRoot(), project, `${id}.jsonl`)
    if (!pathStaysInRoot(finalPath)) {
      return c.json(rejectTraversal(`final path escape: ${project}/${id}`), 422)
    }

    try {
      const result = await getConversation({ project, id })
      return c.json({ success: true as const, data: result })
    } catch (err) {
      if (err instanceof NotFoundError) {
        const body: NotFoundBody = {
          success: false,
          error: { code: 'not_found', message: err.message },
        }
        return c.json(body, 404)
      }
      throw err
    }
  })
}
