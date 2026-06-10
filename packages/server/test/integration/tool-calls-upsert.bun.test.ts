/**
 * Sprint 69 T69-6 — Pre-scaffold: Parser upsert + durationMs accuracy + hooksFiredCount.
 *
 * Pre-scaffolded 2026-05-07. BE implements T69-1..3:
 *   T69-1: Parser uses tool_use_id as tool_calls.id; upserts on tool_result
 *   T69-2: Analytics adds hooksFiredCount field
 *   T69-3: Backfill script (7 days re-parse)
 *
 * Tests verify the new upsert logic and analytics field.
 * All tests use :memory: SQLite with real JSONL parser flow (real-fixture rule).
 *
 * Fixtures: packages/server/test/fixtures/real-jsonl-transcripts/ (Sprint 8D)
 * or minimal synthetic JSONL (valid format, not spec-derived shapes).
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, type SseBroadcaster } from '../../src/app.js'
import { createDb, type CcmDb } from '../../src/db/index.js'
import { createLogger } from '../../src/logging.js'
import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'
import { sessions, toolCalls } from '../../src/db/schema.js'

const AUTH = { Authorization: 'Bearer test-token' }

let tmp: string
let dbHandle: ReturnType<typeof createDb>
let db: CcmDb
let app: ReturnType<typeof createApp>

function seedSession(id: string) {
  const now = Date.now()
  db.insert(sessions)
    .values({
      id,
      projectPath: '/home/dev/project',
      status: 'active',
      startedAt: now - 60_000,
      tokenInputTotal: 0,
      tokenOutputTotal: 0,
      costEstimate: 0,
    })
    .onConflictDoNothing()
    .run()
}

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-tool-upsert-'))
  dbHandle = createDb(':memory:')
  db = dbHandle.db
  const { logger } = createLogger({ inMemory: true, level: 'silent' })
  const broadcaster: SseBroadcaster = { publish: () => undefined }
  app = createApp({ db, logger, broadcaster, settingsCwd: tmp, settingsHome: tmp })
})

afterEach(() => {
  dbHandle.close()
  rmSync(tmp, { recursive: true, force: true })
})

// ─── Sprint 69 T69-1: Parser upsert logic ────────────────────────────────────
//
// New parser behavior: tool_use_id becomes tool_calls.id.
// tool_use event → INSERT with hookEvent=PreToolUse, durationMs=null, status=pending
// tool_result event → UPSERT (ON CONFLICT id) → sets hookEvent=PostToolUse, status, durationMs
//
// These todos require BE T69-1 to ship before they can be filled with real assertions.
// The existing tool-calls-duration.bun.test.ts covers field-level API tests.
// These tests cover the parser-level upsert flow.

describe('tool_calls upsert — Sprint 69 T69-1 (parser fix)', () => {
  it.todo('tool_use creates row with hookEvent=PreToolUse, durationMs=null, status=pending')
  // Acceptance: after parsing a JSONL line with type="tool_use":
  //   db.select().from(toolCalls).where(eq(toolCalls.id, toolUseId)).get()
  //   → { hookEvent: 'PreToolUse', durationMs: null, status: 'pending' }
  // Use minimal JSONL tool_use message + coldStartCatchup or routeLine directly

  it.todo(
    'tool_result upserts same row, sets hookEvent=PostToolUse, status, durationMs=now-createdAt',
  )
  // Acceptance: after parsing JSONL tool_result for same tool_use_id:
  //   same row now has { hookEvent: 'PostToolUse', status: 'success'|'error', durationMs: number > 0 }
  //   durationMs ≈ createdAt_of_result - createdAt_of_tool_use
  // Verify: only 1 row exists (not 2) after both events parsed

  it.todo('orphan tool_result (no preceding tool_use) creates row with durationMs=null')
  // Acceptance: tool_result with no matching tool_use_id in DB:
  //   creates a new row with durationMs=null (cannot compute duration without start)
  //   hookEvent='PostToolUse' (best effort)

  it.todo('ON CONFLICT preserves existing durationMs (re-parse safety)')
  // Acceptance: re-parsing same JSONL (e.g. after T69-3 backfill):
  //   if row already has durationMs > 0, a second parse of tool_use does NOT overwrite durationMs
  //   ON CONFLICT(id) DO UPDATE SET ... excludes durationMs if already set
  // This prevents re-parse from zeroing out correctly-computed durations
})

// ─── Sprint 69 T69-2: Analytics hooksFiredCount ───────────────────────────────
//
// New field in GET /api/analytics response: totals.hooksFiredCount
// Counts tool_calls rows where hookEvent IS NOT NULL AND createdAt in window
// (using hookEvent as proxy for "hook fired" since hooks capture PreToolUse events)

describe('GET /api/analytics — hooksFiredCount (Sprint 69 T69-2)', () => {
  it.todo('/api/analytics returns hooksFiredCount in totals')
  // Acceptance: GET /api/analytics → 200
  //   body.data.totals.hooksFiredCount is a number >= 0
  //   Field present even when 0 (not undefined)

  it.todo('hooksFiredCount counts tool_calls with hookEvent set in window')
  // Acceptance: seed 3 tool_calls with hookEvent='PreToolUse' in window
  //   + 2 tool_calls with hookEvent=null
  //   GET /api/analytics → totals.hooksFiredCount === 3
  //   tool_calls without hookEvent not counted
})
