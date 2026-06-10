/**
 * Sprint 53A T53A-12 — Pre-scaffold: /api/tracing/sessions/:id/tool-calls durationMs.
 *
 * Pre-scaffolded 2026-05-06. BE implements T53A-4/5.
 *
 * Problem discovered during tester pre-scaffold:
 *   curl /api/tracing/sessions/:id/tool-calls → durationMs: null on ALL real rows.
 *   Root cause: tool_calls created at PreToolUse time (durationMs: null) and
 *   PostToolUse path does not currently back-fill durationMs.
 *   Source: packages/server/src/tracing/parser/shapes/assistant-tool-use.ts:61
 *
 * Timeline visualization (T53A-6) requires durationMs to render bar widths.
 * Without it, all bars render as zero-width (broken UX).
 *
 * BE T53A-4/5 must either:
 *   A) Compute durationMs during PostToolUse capture (preferred — exact measurement)
 *   B) Derive from endedAt - createdAt if those exist (fallback)
 *   C) Return durationMs as null and let FE render minimum-width bars (least preferred)
 *
 * Tests verify option A (real durationMs from PostToolUse timing). If BE chooses
 * option C, these tests would be replaced with min-width bar tests in FE.
 *
 * All tests use :memory: SQLite seeded inline (real-fixture rule — no synthetic curl).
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

// ─── Seed helpers ─────────────────────────────────────────────────────────────

function seedSession(id: string, startedAt = Date.now() - 10_000) {
  db.insert(sessions)
    .values({
      id,
      projectPath: '/home/dev/project',
      status: 'ended',
      startedAt,
      endedAt: startedAt + 10_000,
      tokenInputTotal: 1000,
      tokenOutputTotal: 200,
      costEstimate: 0.01,
    })
    .onConflictDoNothing()
    .run()
}

function seedToolCall(
  id: string,
  sessionId: string,
  opts: {
    toolName?: string
    status?: string
    durationMs?: number | null
    createdAt?: number
  } = {},
) {
  db.insert(toolCalls)
    .values({
      id,
      sessionId,
      toolName: opts.toolName ?? 'Bash',
      status: opts.status ?? 'success',
      durationMs: opts.durationMs ?? null,
      createdAt: opts.createdAt ?? Date.now() - 5_000,
    })
    .onConflictDoNothing()
    .run()
}

// ─── Test lifecycle ───────────────────────────────────────────────────────────

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-tool-duration-'))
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

async function req(path: string) {
  return app.request(path, { method: 'GET', headers: AUTH })
}

type ToolCallItem = {
  id: string
  toolName: string
  status: string
  durationMs: number | null
  createdAt: number
}

// ─── T53A-4/5: durationMs in /api/tracing/sessions/:id/tool-calls ─────────────

describe('GET /api/tracing/sessions/:id/tool-calls — durationMs for timeline (Sprint 53A)', () => {
  it('returns durationMs as a number when populated in DB', async () => {
    seedSession('s-dur')
    seedToolCall('tc-fast', 's-dur', { toolName: 'Read', durationMs: 250, status: 'success' })
    seedToolCall('tc-slow', 's-dur', { toolName: 'Bash', durationMs: 3500, status: 'success' })

    const res = await req('/api/tracing/sessions/s-dur/tool-calls')
    expect(res.status).toBe(200)

    const body = (await res.json()) as { data: { items: ToolCallItem[] } }
    const fast = body.data.items.find((t) => t.id === 'tc-fast')
    const slow = body.data.items.find((t) => t.id === 'tc-slow')

    expect(fast).toBeDefined()
    expect(typeof fast!.durationMs).toBe('number')
    expect(fast!.durationMs).toBe(250)

    expect(slow).toBeDefined()
    expect(slow!.durationMs).toBe(3500)
  })

  it('returns durationMs as null when not yet populated (pre-PostToolUse state)', async () => {
    // This is the CURRENT state — tool created at PreToolUse time with durationMs=null.
    // After T53A-4/5, BE should ensure new tool calls have durationMs populated.
    // Old/existing rows may still be null — this test documents current behavior.
    seedSession('s-null-dur')
    seedToolCall('tc-null', 's-null-dur', { toolName: 'Bash', durationMs: null })

    const res = await req('/api/tracing/sessions/s-null-dur/tool-calls')
    expect(res.status).toBe(200)

    const body = (await res.json()) as { data: { items: ToolCallItem[] } }
    const item = body.data.items.find((t) => t.id === 'tc-null')
    expect(item).toBeDefined()
    // durationMs is present in response (field exists), value may be null for old rows
    expect('durationMs' in item!).toBe(true)
  })

  it('returns createdAt as a number (ms epoch) for timeline positioning', async () => {
    const now = Date.now()
    seedSession('s-pos', now - 5_000)
    seedToolCall('tc-pos', 's-pos', {
      toolName: 'Edit',
      durationMs: 400,
      createdAt: now - 3_000, // 2000ms after session start
    })

    const res = await req('/api/tracing/sessions/s-pos/tool-calls')
    expect(res.status).toBe(200)

    const body = (await res.json()) as { data: { items: ToolCallItem[] } }
    const item = body.data.items.find((t) => t.id === 'tc-pos')
    expect(item).toBeDefined()
    expect(typeof item!.createdAt).toBe('number')
    expect(item!.createdAt).toBe(now - 3_000)
  })

  it('returns status field for bar color determination', async () => {
    seedSession('s-status')
    seedToolCall('tc-ok', 's-status', { toolName: 'Bash', status: 'success', durationMs: 100 })
    seedToolCall('tc-err', 's-status', { toolName: 'Read', status: 'error', durationMs: 50 })

    const res = await req('/api/tracing/sessions/s-status/tool-calls')
    expect(res.status).toBe(200)

    const body = (await res.json()) as { data: { items: ToolCallItem[] } }
    const ok = body.data.items.find((t) => t.id === 'tc-ok')
    const err = body.data.items.find((t) => t.id === 'tc-err')

    expect(ok?.status).toBe('success')
    expect(err?.status).toBe('error')
  })

  it('returns toolName field for bar label', async () => {
    seedSession('s-name')
    seedToolCall('tc-bash', 's-name', { toolName: 'Bash', durationMs: 200 })
    seedToolCall('tc-read', 's-name', { toolName: 'Read', durationMs: 100 })
    seedToolCall('tc-edit', 's-name', { toolName: 'Edit', durationMs: 300 })

    const res = await req('/api/tracing/sessions/s-name/tool-calls')
    expect(res.status).toBe(200)

    const body = (await res.json()) as { data: { items: ToolCallItem[] } }
    const names = new Set(body.data.items.map((t) => t.toolName))
    expect(names).toContain('Bash')
    expect(names).toContain('Read')
    expect(names).toContain('Edit')
  })

  it('returns 404 for unknown session', async () => {
    const res = await req('/api/tracing/sessions/no-such-session/tool-calls')
    expect(res.status).toBe(404)
  })

  it('respects limit param', async () => {
    seedSession('s-limit')
    for (let i = 0; i < 5; i++) {
      seedToolCall(`tc-${i}`, 's-limit', { toolName: 'Bash', durationMs: i * 100 })
    }

    const res = await req('/api/tracing/sessions/s-limit/tool-calls?limit=3')
    expect(res.status).toBe(200)

    const body = (await res.json()) as { data: { items: ToolCallItem[]; total: number } }
    expect(body.data.items).toHaveLength(3)
    expect(body.data.total).toBe(5) // total = all, items = limited
  })
})

// ─── T53A-4/5 todo: durationMs back-fill via PostToolUse ──────────────────────

describe('GET /api/tracing/sessions/:id/tool-calls — Sprint 53A durationMs back-fill', () => {
  // NOTE: These todos require BE to implement PostToolUse durationMs computation.
  // The tracing parser (assistant-tool-use.ts) currently sets durationMs: null at creation.
  // BE must either:
  //   A) Track startTime in PreToolUse and compute elapsed in PostToolUse capture
  //   B) Accept durationMs as a field from the JSONL tool_result message
  // Until T53A-4/5 is implemented, all real rows will have durationMs=null.

  it.todo('tool_call.durationMs is non-null for newly-ingested JSONL sessions after T53A-4/5 fix')
  // Acceptance: after BE fix, parsing a real JSONL with tool use results in
  //   durationMs > 0 for tool calls that have completed.
  // Test approach: use real-jsonl-transcripts fixture + coldStartCatchup,
  //   query tool-calls endpoint, verify durationMs is a number > 0.
  // Leave as todo until BE documents which JSONL field carries duration.

  it.todo('tool_call.durationMs = null is gracefully handled (FE renders min-width bar or skips)')
  // Acceptance: when BE cannot populate durationMs (old rows), FE timeline renders
  //   either a minimum-width bar (1px) or skips the bar.
  // This is a FE defensive case, not a server test.
})
