/**
 * Sprint 25B T25B-3 + Sprint 25C T25C-2 — Rules REST endpoints.
 *
 * POST /api/rules/preview  — generate bash script (preview, no disk write)
 * GET  /api/rules           — list all rules
 * PUT  /api/rules/:id       — create/update rule
 * DELETE /api/rules/:id     — delete rule
 * POST /api/rules/test      — evaluate rule against payload → EvalResult
 *
 * Auth + rate-limit: Sprint 15B opt-in pattern.
 * :id validated with /^[a-zA-Z0-9_-]+$/ (same as Sprint 19 agents pattern).
 */

import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { RuleZ, evaluateRule } from '../rules/evaluator.js'
import { generateBashScript } from '../rules/bash-generator.js'
import { listRules, getRule, upsertRule, deleteRule } from '../rules/store.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'

// ─── Schemas ──────────────────────────────────────────────────────────────────

const PreviewBody = z.object({ rule: RuleZ })

const TestBody = z.object({
  rule: RuleZ,
  payload: z.record(z.string(), z.unknown()),
})

// ─── Name guard (path traversal) ─────────────────────────────────────────────

const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/

function requireSafeId(id: string): void {
  if (!SAFE_ID_RE.test(id)) {
    throw new HTTPException(422, {
      message: `Invalid rule id '${id}': must match /^[a-zA-Z0-9_-]+$/`,
    })
  }
}

// ─── Route mounting ───────────────────────────────────────────────────────────

export function mountRulesRoutes(app: Hono): void {
  const auth = bearerAuth()
  const limiter = rateLimit()

  // ── POST /api/rules/preview ─────────────────────────────────────────────────
  // Must be BEFORE /api/rules/:id to prevent "preview" being treated as an id
  app.post('/api/rules/preview', auth, limiter, validateRequest('json', PreviewBody), (c) => {
    const { rule } = getValidated<z.infer<typeof PreviewBody>>(c, 'json')
    const bashScript = generateBashScript(rule as Parameters<typeof generateBashScript>[0])
    return c.json({ success: true as const, data: { bashScript } })
  })

  // ── POST /api/rules/test ────────────────────────────────────────────────────
  // Must be BEFORE /api/rules/:id for same reason
  app.post('/api/rules/test', auth, limiter, validateRequest('json', TestBody), (c) => {
    const { rule, payload } = getValidated<z.infer<typeof TestBody>>(c, 'json')
    const result = evaluateRule(rule as Parameters<typeof evaluateRule>[0], payload)
    return c.json({ success: true as const, data: result })
  })

  // ── GET /api/rules ──────────────────────────────────────────────────────────
  app.get('/api/rules', auth, limiter, (c) => {
    const db = c.get('db')
    const items = listRules(db)
    return c.json({ success: true as const, data: { items } })
  })

  // ── PUT /api/rules/:id ──────────────────────────────────────────────────────
  app.put('/api/rules/:id', auth, limiter, validateRequest('json', RuleZ), (c) => {
    const { id } = c.req.param() as { id: string }
    requireSafeId(id)
    const rule = getValidated<z.infer<typeof RuleZ>>(c, 'json') as Parameters<typeof upsertRule>[1]
    // Enforce: rule.id must match :id (or be absent — take from URL)
    const ruleWithId = { ...rule, id }
    const db = c.get('db')
    upsertRule(db, ruleWithId)
    return c.json({ success: true as const, data: ruleWithId })
  })

  // ── DELETE /api/rules/:id ───────────────────────────────────────────────────
  app.delete('/api/rules/:id', auth, limiter, (c) => {
    const { id } = c.req.param() as { id: string }
    requireSafeId(id)
    const db = c.get('db')
    const existed = deleteRule(db, id)
    if (!existed) throw new HTTPException(404, { message: `Rule '${id}' not found` })
    return c.json({ success: true as const, data: { deleted: true } })
  })
}
