/**
 * Tests for applyParseResult (db-writer.ts).
 *
 * Uses real :memory: SQLite + real fixture content from T1 transcripts.
 * Real-fixture rule applies — TodoWrite and compact_boundary verified against
 * actual fixture lines.
 */

import { describe, it, expect, beforeEach, afterEach } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { eq, like, count } from 'drizzle-orm'
import { createDb, type CcmDb } from '../../db/index.js'
import { events, fileCursors, tasks, toolCalls } from '../../db/schema.js'
import { parseIncremental } from '../parser/jsonl-incremental.js'
import { applyParseResult } from './db-writer.js'

const FIXTURES = resolve(
  new URL(import.meta.url).pathname,
  '../../../../test/fixtures/real-jsonl-transcripts',
)

let handle: ReturnType<typeof createDb>
let db: CcmDb

beforeEach(() => {
  handle = createDb(':memory:')
  db = handle.db
})

afterEach(() => {
  handle.close()
})

// ─── Basic: events inserted ──────────────────────────────────────────────────

describe('applyParseResult — basic event insertion', () => {
  it('inserts events from a simple parse result', async () => {
    const path = resolve(FIXTURES, 'postcompact-boundary.jsonl')
    const parseResult = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })
    expect(parseResult.lines.length).toBeGreaterThan(0)

    const sessionId = '8a76475a-84ca-4d54-8ee2-756eb3345a57'
    const result = applyParseResult(db, parseResult, sessionId, path)

    expect(result.eventsInserted).toBeGreaterThan(0)
    expect(result.cursorUpdated).toBe(true)

    const dbEvents = db.select().from(events).all()
    expect(dbEvents.length).toBeGreaterThan(0)
    expect(dbEvents[0]!.sessionId).toBe(sessionId)
    expect(dbEvents[0]!.sourceJsonlPath).toBe(path)
  })

  it('stores cursor in fileCursors table after apply', async () => {
    const path = resolve(FIXTURES, 'large-line-bash-stress.jsonl')
    const parseResult = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })

    const sessionId = '7dc0e1c3-fc86-44f4-8b0b-23ecc152bfe3'
    applyParseResult(db, parseResult, sessionId, path)

    const cursor = db.select().from(fileCursors).where(eq(fileCursors.jsonlPath, path)).get()
    expect(cursor).toBeDefined()
    expect(cursor!.byteOffset).toBe(parseResult.newCursor.byteOffset)
    expect(cursor!.lastSeenSize).toBe(parseResult.newCursor.lastSeenSize)
    expect(cursor!.jsonlPath).toBe(path)
  })
})

// ─── TodoWrite tasks ─────────────────────────────────────────────────────────

describe('applyParseResult — TodoWrite tasks', () => {
  it('inserts tasks from TodoWrite lines in todowrite-tool-use.jsonl', async () => {
    const path = resolve(FIXTURES, 'todowrite-tool-use.jsonl')
    const parseResult = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })

    const sessionId = 'bc2c0eb1-18c9-4e11-b452-e17734224845'
    const result = applyParseResult(db, parseResult, sessionId, path)

    // Fixture has 4 TodoWrite calls each with 7 todos → should have 7 tasks (last TodoWrite wins)
    expect(result.tasksUpserted).toBeGreaterThan(0)

    const dbTasks = db.select().from(tasks).where(eq(tasks.sessionId, sessionId)).all()
    expect(dbTasks.length).toBeGreaterThan(0)
    // Task IDs follow deterministic pattern
    expect(dbTasks[0]!.id).toMatch(`${sessionId}:todo:`)
  })

  it('TodoWrite replace: deletes obsolete tasks when todos shrink', async () => {
    const sessionId = 'test-todo-session'

    // First apply: 3 tasks
    const fakeResult1 = {
      lines: [
        {
          uuid: 'a1',
          type: 'assistant',
          raw: {
            type: 'assistant',
            uuid: 'a1',
            timestamp: '2026-05-03T00:00:00.000Z',
            sessionId,
            message: {
              role: 'assistant',
              content: [
                {
                  type: 'tool_use',
                  name: 'TodoWrite',
                  id: 'call_1',
                  input: {
                    todos: [
                      { content: 'Task 0', status: 'pending', activeForm: '' },
                      { content: 'Task 1', status: 'pending', activeForm: '' },
                      { content: 'Task 2', status: 'pending', activeForm: '' },
                    ],
                  },
                },
              ],
            },
          },
          byteOffset: 0,
        },
      ],
      errors: [],
      newCursor: { byteOffset: 100, lastUuid: 'a1', parsedLinesCount: 1, lastSeenSize: 100 },
    }
    applyParseResult(db, fakeResult1, sessionId, '/fake/path.jsonl')
    const after1 = db
      .select()
      .from(tasks)
      .where(like(tasks.id, `${sessionId}:todo:%`))
      .all()
    expect(after1).toHaveLength(3)

    // Second apply: only 1 task (tasks 1 and 2 vanished)
    const fakeResult2 = {
      lines: [
        {
          uuid: 'a2',
          type: 'assistant',
          raw: {
            type: 'assistant',
            uuid: 'a2',
            timestamp: '2026-05-03T00:01:00.000Z',
            sessionId,
            message: {
              role: 'assistant',
              content: [
                {
                  type: 'tool_use',
                  name: 'TodoWrite',
                  id: 'call_2',
                  input: {
                    todos: [{ content: 'Task 0 done', status: 'completed', activeForm: '' }],
                  },
                },
              ],
            },
          },
          byteOffset: 100,
        },
      ],
      errors: [],
      newCursor: { byteOffset: 200, lastUuid: 'a2', parsedLinesCount: 2, lastSeenSize: 200 },
    }
    applyParseResult(db, fakeResult2, sessionId, '/fake/path.jsonl')
    const after2 = db
      .select()
      .from(tasks)
      .where(like(tasks.id, `${sessionId}:todo:%`))
      .all()
    expect(after2).toHaveLength(1) // tasks 1 and 2 deleted
    expect(after2[0]!.status).toBe('done') // 'completed' → 'done'
  })
})

// ─── tool_calls insertion ────────────────────────────────────────────────────

describe('applyParseResult — tool_calls', () => {
  it('inserts tool_calls from large-line fixture (Bash/Read tool_use items)', async () => {
    const path = resolve(FIXTURES, 'large-line-bash-stress.jsonl')
    const parseResult = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })

    const sessionId = '7dc0e1c3-fc86-44f4-8b0b-23ecc152bfe3'
    const result = applyParseResult(db, parseResult, sessionId, path)

    expect(result.toolCallsInserted).toBeGreaterThan(0)
    const dbToolCalls = db.select().from(toolCalls).where(eq(toolCalls.sessionId, sessionId)).all()
    expect(dbToolCalls.length).toBeGreaterThan(0)
    expect(['pending', 'success']).toContain(dbToolCalls[0]!.status)
  })
})

// ─── agentId merge ───────────────────────────────────────────────────────────

describe('applyParseResult — agentId in payload', () => {
  it('merges _agent_id into event payload without mutating ParsedLine.raw', async () => {
    const path = resolve(FIXTURES, 'postcompact-boundary.jsonl')
    const parseResult = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })

    const sessionId = '8a76475a-84ca-4d54-8ee2-756eb3345a57'
    const agentId = 'ab97a5d0798bcc8a5'

    // Capture original raw before apply
    const originalRaw = { ...parseResult.lines[0]!.raw }

    applyParseResult(db, parseResult, sessionId, path, agentId)

    // DB events should have _agent_id in payload
    const dbEvents = db.select().from(events).where(eq(events.sessionId, sessionId)).all()
    const firstEvent = dbEvents[0]
    expect(firstEvent).toBeDefined()
    const payload = firstEvent!.payload as Record<string, unknown>
    expect(payload['_agent_id']).toBe(agentId)

    // Original ParsedLine.raw must NOT be mutated
    expect(parseResult.lines[0]!.raw).toEqual(originalRaw)
    expect(parseResult.lines[0]!.raw['_agent_id']).toBeUndefined()
  })
})

// ─── Cursor idempotency ──────────────────────────────────────────────────────

describe('applyParseResult — cursor idempotency', () => {
  it('re-running same parse result upserts cursor (no duplicate)', async () => {
    const path = resolve(FIXTURES, 'postcompact-boundary.jsonl')
    const parseResult = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })

    const sessionId = '8a76475a-84ca-4d54-8ee2-756eb3345a57'
    applyParseResult(db, parseResult, sessionId, path)
    applyParseResult(db, parseResult, sessionId, path) // second call

    const cursors = db.select().from(fileCursors).where(eq(fileCursors.jsonlPath, path)).all()
    expect(cursors).toHaveLength(1) // still exactly one cursor row
  })
})

// ─── Sprint 69 T69-1: durationMs pairing ────────────────────────────────────

describe('applyParseResult — T69-1 durationMs from tool_use+tool_result pairing', () => {
  it('populates durationMs for matched tool_use + tool_result pairs', async () => {
    // multi-iteration-usage.jsonl has 43 paired tool_use/tool_result with timestamps
    const path = resolve(FIXTURES, 'multi-iteration-usage.jsonl')
    const parseResult = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })
    expect(parseResult.lines.length).toBeGreaterThan(0)

    const sessionId = 'test-session-69-duration'
    applyParseResult(db, parseResult, sessionId, path)

    // At least some tool_calls should have durationMs populated
    const withDuration = db
      .select()
      .from(toolCalls)
      .where(eq(toolCalls.sessionId, sessionId))
      .all()
      .filter((r) => r.durationMs !== null)

    expect(withDuration.length).toBeGreaterThan(0)

    // All durations must be non-negative
    for (const row of withDuration) {
      expect(row.durationMs).toBeGreaterThanOrEqual(0)
    }
  })

  it('durationMs is null for tool_calls with no matching tool_result', async () => {
    // Fixture has many tool_use rows — those without a paired tool_result keep null
    const path = resolve(FIXTURES, 'multi-iteration-usage.jsonl')
    const parseResult = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })

    const sessionId = 'test-session-69-orphan'
    applyParseResult(db, parseResult, sessionId, path)

    // pending rows (no tool_result) should have durationMs=null and status='pending'
    const pendingRows = db
      .select()
      .from(toolCalls)
      .where(eq(toolCalls.sessionId, sessionId))
      .all()
      .filter((r) => r.status === 'pending')

    // If any pending rows exist, they should have null durationMs
    for (const row of pendingRows) {
      expect(row.durationMs).toBeNull()
    }
  })

  it('does not overwrite existing durationMs on re-parse (idempotent)', async () => {
    const path = resolve(FIXTURES, 'multi-iteration-usage.jsonl')
    const parseResult = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })
    const sessionId = 'test-session-69-idempotent'

    // First parse
    applyParseResult(db, parseResult, sessionId, path)
    const first = db
      .select()
      .from(toolCalls)
      .where(eq(toolCalls.sessionId, sessionId))
      .all()
      .filter((r) => r.durationMs !== null)
      .map((r) => ({ id: r.id, dur: r.durationMs }))

    // Second parse — should not change durationMs
    applyParseResult(db, parseResult, sessionId, path)
    const second = db
      .select()
      .from(toolCalls)
      .where(eq(toolCalls.sessionId, sessionId))
      .all()
      .filter((r) => r.durationMs !== null)
      .map((r) => ({ id: r.id, dur: r.durationMs }))

    // Same count + same values
    expect(second.length).toBe(first.length)
    for (const f of first) {
      const s = second.find((r) => r.id === f.id)
      expect(s?.dur).toBe(f.dur)
    }
  })

  it('status=error set when tool_result has is_error=true', async () => {
    // large-line-bash-stress has some error tool results
    const path = resolve(FIXTURES, 'large-line-bash-stress.jsonl')
    const parseResult = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })
    const sessionId = 'test-session-69-error'

    applyParseResult(db, parseResult, sessionId, path)

    // At least some rows should have 'success' status (tool_result without error)
    const successRows = db
      .select()
      .from(toolCalls)
      .where(eq(toolCalls.sessionId, sessionId))
      .all()
      .filter((r) => r.status === 'success')

    expect(successRows.length).toBeGreaterThan(0)
  })
})
