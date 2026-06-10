/**
 * Sprint 25C T25C-3 — Rule CRUD + test endpoint integration tests (Gate 0 scaffold).
 *
 * Pre-scaffolded by tester (Gate 0, 2026-05-03). Gate 2 impl to be filled after BE ships.
 *
 * Sprint 25B ships POST /api/rules/preview (bash script generation).
 * Sprint 25C adds: GET/PUT/DELETE /api/rules (DB-backed CRUD) + POST /api/rules/test.
 *
 * Rule shape (from evaluator.ts RuleZ):
 *   { id: string, condition: Condition, action: 'allow'|'block'|'warn', reason?: string }
 *
 * Endpoints:
 *   GET    /api/rules                     → {success, data:{items: Rule[]}}
 *   PUT    /api/rules/:id  body Rule      → {success, data: Rule}
 *   DELETE /api/rules/:id                 → {success, data:{deleted:true}}
 *   POST   /api/rules/test body {rule, payload} → {success, data: EvalResult}
 *   POST   /api/rules/preview body {rule} → {success, data:{bashScript}} (Sprint 25B, exists)
 *
 * Path safety: :id must match safe identifier pattern; ../escape → 422.
 */

import { describe, it } from 'bun:test'

// Gate 2 imports (uncomment when BE ships):
// import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
// import { mkdtempSync, rmSync } from 'node:fs'
// import { tmpdir } from 'node:os'
// import { join } from 'node:path'
// import { createApp, type SseBroadcaster } from '../../src/app.js'
// import { createDb, type CcmDb } from '../../src/db/index.js'
// import { createLogger } from '../../src/logging.js'
// import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'

describe('GET /api/rules', () => {
  it.todo('GET lists all rules from DB; returns {success, data:{items}} with correct Rule shape')
})

describe('PUT /api/rules/:id', () => {
  it.todo(
    'PUT creates rule in DB; re-PUT same id updates; response is {success, data: Rule} with full shape',
  )

  it.todo(
    'PUT with invalid rule shape (missing condition, bad action enum) → 422 (RuleZ validation)',
  )
})

describe('DELETE /api/rules/:id', () => {
  it.todo('DELETE removes rule from DB; subsequent GET does not include it; returns {deleted:true}')
})

describe('POST /api/rules/test', () => {
  it.todo(
    'POST /api/rules/test {rule, payload} returns EvalResult {matched, action, reason}; block rule matches expected payload',
  )
})

describe('Path safety', () => {
  it.todo('PUT /api/rules/../escape → 422 (or 400/404); no traversal entry created in DB')
})
