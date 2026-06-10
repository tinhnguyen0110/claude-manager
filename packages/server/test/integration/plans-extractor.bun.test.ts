/**
 * Sprint 18 T18-4 — Plan extractor + GET /api/sessions/:id/plans stubs (Gate 0).
 *
 * Pre-scaffolded by tester (Gate 0, 2026-05-03). All it.todo replaced after BE ships.
 *
 * Plan source: `mcp__ui__present` tool_use entries with `input.type === 'plan'`
 * in session JSONL transcripts. Extractor reads transcript_path → parses → inserts plans.
 *
 * Plan envelope (plans table):
 *   {id, sessionId, content (markdown), version, createdAt}
 *   version: chronological order per session (1, 2, 3...)
 *
 * API: GET /api/sessions/:id/plans
 *   Response: {success: true, data: {items: Plan[]}}
 *   Empty (no plans): {success: true, data: {items: []}} — NOT 404
 *
 * Real fixture: packages/server/test/fixtures/real-jsonl-transcripts/devcrew-mcp-ui-plan.jsonl
 *   Source: devcrew-backend session 26faf544-... (27 lines, 1 plan entry)
 *   Plan: "Lo-Fi Hip Hop Beat — Production Plan" (markdown with ## header + bold text)
 *
 * Pattern refs:
 *   - test/integration/tracing-pipeline.bun.test.ts (coldStartCatchup + :memory: DB)
 *   - src/tracing/parser/shapes/assistant-tool-use.ts (extractToolUse pattern)
 *   - sprints/plan_sprint_18.md §T18-1 extractor
 */

import { describe, it } from 'bun:test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const FIXTURES = resolve(__dirname, '../fixtures/real-jsonl-transcripts')
const REAL_FIXTURE = resolve(FIXTURES, 'devcrew-mcp-ui-plan.jsonl')
const HAS_FIXTURE = existsSync(REAL_FIXTURE)

// ─── Gate 2 imports (uncomment when BE ships T18-1 + T18-2) ──────────────────
// import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
// import { mkdtempSync, rmSync, mkdirSync, copyFileSync } from 'node:fs'
// import { tmpdir } from 'node:os'
// import { join } from 'node:path'
// import { createApp, type SseBroadcaster } from '../../src/app.js'
// import { createDb, type CcmDb } from '../../src/db/index.js'
// import { sessions, plans } from '../../src/db/schema.js'
// import { createLogger } from '../../src/logging.js'
// import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'
// import { extractPlansFromJSONL } from '../../src/tracing/plans/extractor.js'

// ─── Sprint 18 — Plan extractor tests ────────────────────────────────────────

describe('Sprint 18 — mcp__ui__present plan extractor', () => {
  /**
   * Gate 2 impl notes (EXTRACTOR SELECTIVITY):
   * - Create a synthetic JSONL with 3 mcp__ui__present entries:
   *   1. input.type = 'plan' (should extract)
   *   2. input.type = 'progress' (should skip)
   *   3. input.type = 'result' (should skip)
   * - Run extractor on this JSONL
   * - Assert: only 1 plan extracted (type='plan' only)
   * - Assert: extracted plan.content matches the plan entry's input.description
   * Per kickoff: "extracts mcp__ui__present with input.type=='plan' only"
   */
  it.todo(
    'extractor extracts mcp__ui__present type=plan only (skips progress, result)',
    () => undefined,
  )

  /**
   * Gate 2 impl notes (VERSION ORDERING):
   * - Create JSONL with 3 plan entries (plan-A at T1, plan-B at T2, plan-C at T3)
   * - Run extractor
   * - Assert: plan-A.version = 1, plan-B.version = 2, plan-C.version = 3
   * - Assert: versions are assigned in chronological order (earliest = version 1)
   * Per kickoff: "extractor assigns version 1, 2, 3 in chronological order per session"
   */
  it.todo('extractor assigns version 1/2/3 chronologically per session', () => undefined)

  /**
   * Gate 2 impl notes (API HAPPY PATH):
   * - Seed session + run extractor on a JSONL with 1 plan entry
   * - GET /api/sessions/:id/plans with AUTH header
   * - Assert: 200 response
   * - Assert: body.success = true
   * - Assert: body.data.items is array with 1 item
   * - Assert: item has {id, sessionId, content (string), version (number), createdAt (number)}
   * - Assert: item.version = 1
   * Per plan: "GET /api/sessions/:id/plans returns populated envelope after extraction"
   */
  it.todo(
    'GET /api/sessions/:id/plans returns populated envelope after extraction',
    () => undefined,
  )

  /**
   * Gate 2 impl notes (EMPTY SESSION — NOT 404):
   * - Seed session with no JSONL or JSONL with no mcp__ui__present type=plan entries
   * - GET /api/sessions/:id/plans
   * - Assert: 200 response (NOT 404 — plan-less sessions are valid)
   * - Assert: body.data.items = []
   * Defensive: ensure missing transcript_path doesn't crash → returns empty array
   * Per plan: "GET returns {items:[]} for plan-less session (NOT 404)"
   */
  it.todo(
    'GET /api/sessions/:id/plans returns {items:[]} for plan-less session (not 404)',
    () => undefined,
  )

  /**
   * Gate 2 impl notes (BOOT BACKFILL):
   * - Insert 2 sessions: one with transcript_path pointing to a JSONL with plans,
   *   one with NULL transcript_path (no JSONL)
   * - Run boot backfill (or call the backfill function directly)
   * - Assert: session with JSONL has plans in DB
   * - Assert: session with NULL transcript_path has 0 plans (no crash)
   * - Assert: backfill is idempotent (run twice → same result, no duplicate plans)
   * Per plan §T18-2: "boot backfill scans sessions with NULL transcript_path,
   *   populates plans table from JSONL"
   */
  it.todo(
    'boot backfill scans sessions, populates plans, handles NULL transcript_path gracefully',
    () => undefined,
  )

  /**
   * Gate 2 impl notes (REAL FIXTURE — devcrew-backend session):
   * - Copy REAL_FIXTURE to tmpdir (preserve original)
   * - Run extractor with sessionId='26faf544-3c7e-49c4-9ce2-155d70f5b3dd'
   * - Skip if fixture not found: `if (!HAS_FIXTURE) { console.log('skip'); return }`
   * - Assert: ≥1 plan extracted
   * - Assert: first plan.content contains '##' (markdown header)
   * - Assert: first plan.content contains 'Lo-Fi Hip Hop' (plan title from fixture)
   * - Assert: plan.version = 1
   * Real fixture: devcrew-mcp-ui-plan.jsonl (27 lines, 1 mcp__ui__present plan entry)
   * Per dispatch: "parse devcrew-backend session, assert ≥1 plan with markdown content"
   */
  it.todo(
    'real-fixture: devcrew-backend JSONL extracts ≥1 plan with markdown content',
    () => undefined,
  )
})
