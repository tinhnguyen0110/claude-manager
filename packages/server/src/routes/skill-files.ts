/**
 * Sprint 20 T20-2 — Skill file manager REST endpoints.
 *
 * Endpoints:
 *   GET    /api/skills/files?scope=project|user|all  → list (omits body)
 *   GET    /api/skills/files/:scope/:name             → single skill (with body)
 *   PUT    /api/skills/files/:scope/:name             → create/update SKILL.md
 *   DELETE /api/skills/files/:scope/:name             → recursive rm of skill dir
 *
 * Auth + rate-limit: Sprint 15B opt-in pattern.
 * Name safety: /^[a-zA-Z0-9_-]+$/ validated BEFORE any business logic.
 */

import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import {
  SkillNameError,
  deleteSkill,
  isValidSkillName,
  listSkills,
  readSkill,
  writeSkill,
  type SkillPathOpts,
} from '../skills/file-io.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'

// ─── Schemas ──────────────────────────────────────────────────────────────────

const ScopeEnum = z.enum(['project', 'user', 'all'])

const ListQuery = z.object({
  scope: ScopeEnum.default('project'),
})

const PutBody = z.object({
  /** Required. Empty string → 422 */
  description: z.string().min(1, 'description is required and must be non-empty').max(65536),
  /** Markdown body after frontmatter. Default empty string. */
  body: z.string().max(1_048_576).default(''),
})

// ─── Guards ───────────────────────────────────────────────────────────────────

function requireSafeName(name: string): void {
  if (!isValidSkillName(name)) {
    throw new HTTPException(422, {
      message: `Invalid skill name '${name}': must match /^[a-zA-Z0-9_-]+$/ (no slashes, dots, or path separators)`,
    })
  }
}

function requireSafeScope(scope: string): asserts scope is 'project' | 'user' {
  if (scope !== 'project' && scope !== 'user') {
    throw new HTTPException(422, {
      message: `Invalid scope '${scope}': must be 'project' or 'user'`,
    })
  }
}

// ─── Route mounting ───────────────────────────────────────────────────────────

export interface SkillFilesRouteOpts extends SkillPathOpts {
  cwd?: string
  home?: string
}

export function mountSkillFilesRoutes(app: Hono, opts: SkillFilesRouteOpts = {}): void {
  const auth = bearerAuth()
  const limiter = rateLimit()
  const pathOpts: SkillPathOpts = {}
  if (opts.cwd !== undefined) pathOpts.cwd = opts.cwd
  if (opts.home !== undefined) pathOpts.home = opts.home

  // ── GET /api/skills/files?scope= ────────────────────────────────────────────
  // Lists skills — omits `body` field for list efficiency.
  app.get('/api/skills/files', auth, limiter, validateRequest('query', ListQuery), (c) => {
    const { scope } = getValidated<z.infer<typeof ListQuery>>(c, 'query')
    const skills = listSkills(scope, pathOpts)
    // Omit body in list response (body can be large; use GET /:name for full content)
    const items = skills.map(({ body: _body, ...rest }) => rest)
    return c.json({ success: true as const, data: { items } })
  })

  // ── GET /api/skills/files/:scope/:name ──────────────────────────────────────
  app.get('/api/skills/files/:scope/:name', auth, limiter, (c) => {
    const { scope, name } = c.req.param() as { scope: string; name: string }
    requireSafeName(name)
    requireSafeScope(scope)
    try {
      const skill = readSkill(scope, name, pathOpts)
      return c.json({ success: true as const, data: skill })
    } catch (err) {
      const e = err as NodeJS.ErrnoException
      if (e.code === 'NOT_FOUND')
        throw new HTTPException(404, { message: `Skill '${name}' not found` })
      throw err
    }
  })

  // ── PUT /api/skills/files/:scope/:name ──────────────────────────────────────
  app.put(
    '/api/skills/files/:scope/:name',
    auth,
    limiter,
    validateRequest('json', PutBody),
    (c) => {
      const { scope, name } = c.req.param() as { scope: string; name: string }
      requireSafeName(name)
      requireSafeScope(scope)

      const input = getValidated<z.infer<typeof PutBody>>(c, 'json')

      writeSkill(scope, name, { name, description: input.description }, input.body, pathOpts)

      const skill = readSkill(scope, name, pathOpts)
      return c.json({ success: true as const, data: skill })
    },
  )

  // ── DELETE /api/skills/files/:scope/:name ───────────────────────────────────
  app.delete('/api/skills/files/:scope/:name', auth, limiter, (c) => {
    const { scope, name } = c.req.param() as { scope: string; name: string }
    requireSafeName(name)
    requireSafeScope(scope)
    try {
      deleteSkill(scope, name, pathOpts)
      return c.json({ success: true as const, data: { deleted: true } })
    } catch (err) {
      if (err instanceof SkillNameError) {
        throw new HTTPException(422, { message: err.message })
      }
      const e = err as NodeJS.ErrnoException
      if (e.code === 'NOT_FOUND')
        throw new HTTPException(404, { message: `Skill '${name}' not found` })
      throw err
    }
  })
}
