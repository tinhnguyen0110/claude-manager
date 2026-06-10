// Drizzle schema + migration unit test — Sprint 2 / T12.
// Covers:
//   • migrations apply cleanly to a fresh `:memory:` database
//   • every spec-§4 table is reachable
//   • basic insert + select round-trip works for each table
//   • JSON columns serialise/deserialise transparently
//   • boolean columns honour `mode: 'boolean'`
//   • foreign-key cascade on session deletion

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import {
  allTables,
  concerns,
  createDb,
  deviations,
  events,
  fileCursors,
  hookDefinitions,
  hookInstances,
  plans,
  providerProfiles,
  sessions,
  tasks,
  toolCalls,
  type CcmDb,
} from './index.js'

let handle: ReturnType<typeof createDb>
let db: CcmDb

beforeEach(() => {
  handle = createDb(':memory:')
  db = handle.db
})

afterEach(() => {
  handle.close()
})

describe('schema + migrations', () => {
  it('declares all 13 tables (9 from spec §4 + provider_profiles + file_cursors + rules + references)', () => {
    expect(Object.keys(allTables).sort()).toEqual(
      [
        'concerns',
        'deviations',
        'events',
        'fileCursors',
        'hookDefinitions',
        'hookInstances',
        'plans',
        'providerProfiles',
        'references',
        'rules',
        'sessions',
        'tasks',
        'toolCalls',
      ].sort(),
    )
  })

  it('migrations create every table on a fresh :memory: db', () => {
    const rows = handle.raw
      .query(
        `SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%'`,
      )
      .all() as { name: string }[]
    const names = rows.map((r) => r.name).sort()
    expect(names).toEqual(
      [
        'concerns',
        'deviations',
        'events',
        'file_cursors',
        'hook_definitions',
        'hook_instances',
        'plans',
        'provider_profiles',
        'references',
        'rules',
        'sessions',
        'tasks',
        'tool_calls',
      ].sort(),
    )
  })

  it('foreign keys are enforced (PRAGMA foreign_keys = ON)', () => {
    const fk = handle.raw.query('PRAGMA foreign_keys').get() as {
      foreign_keys: number
    }
    expect(fk.foreign_keys).toBe(1)
  })
})

describe('round-trip per table', () => {
  const t = 1_700_000_000_000

  it('sessions: insert + select', () => {
    db.insert(sessions)
      .values({
        id: 's1',
        projectPath: '/tmp/x',
        status: 'active',
        logLevel: 'standard',
        modelProvider: 'Anthropic Direct',
        startedAt: t,
        tokenInputTotal: 0,
        tokenOutputTotal: 0,
        costEstimate: 0,
      })
      .run()
    const got = db.select().from(sessions).all()
    expect(got).toHaveLength(1)
    expect(got[0]?.id).toBe('s1')
    expect(got[0]?.costEstimate).toBe(0)
  })

  it('tool_calls: JSON input/output round-trips', () => {
    db.insert(sessions).values({ id: 's2', status: 'active', startedAt: t }).run()
    db.insert(toolCalls)
      .values({
        id: 'tc1',
        sessionId: 's2',
        toolName: 'Bash',
        input: { command: 'ls' },
        output: { stdout: 'README.md\n' },
        durationMs: 12,
        status: 'success',
        createdAt: t,
      })
      .run()
    const got = db.select().from(toolCalls).where(eq(toolCalls.id, 'tc1')).get()
    expect(got?.input).toEqual({ command: 'ls' })
    expect(got?.output).toEqual({ stdout: 'README.md\n' })
  })

  it('tasks: insert + status filter', () => {
    db.insert(sessions).values({ id: 's3', status: 'active', startedAt: t }).run()
    db.insert(tasks)
      .values({
        id: 't1',
        sessionId: 's3',
        title: 'do thing',
        status: 'pending',
        toolCallCount: 0,
      })
      .run()
    const found = db.select().from(tasks).where(eq(tasks.status, 'pending')).all()
    expect(found).toHaveLength(1)
    expect(found[0]?.title).toBe('do thing')
  })

  it('plans: stores content + version', () => {
    db.insert(sessions).values({ id: 's4', status: 'active', startedAt: t }).run()
    db.insert(plans)
      .values({
        id: 'p1',
        sessionId: 's4',
        content: '# plan',
        version: 2,
        createdAt: t,
        source: 'ExitPlanMode',
      })
      .run()
    const got = db.select().from(plans).get()
    expect(got?.content).toBe('# plan')
    expect(got?.version).toBe(2)
    expect(got?.source).toBe('ExitPlanMode')
  })

  it('events: AUTOINCREMENT id assigned by SQLite', () => {
    db.insert(events)
      .values({ eventType: 'session_started', payload: { x: 1 }, createdAt: t })
      .run()
    db.insert(events)
      .values({ eventType: 'tool_call', payload: { y: 2 }, createdAt: t + 1 })
      .run()
    const rows = db.select().from(events).all()
    expect(rows).toHaveLength(2)
    expect(rows[0]?.id).toBeGreaterThan(0)
    expect(rows[1]?.id ?? 0).toBeGreaterThan(rows[0]?.id ?? 0)
  })

  it('hook_definitions + hook_instances: FK + boolean column', () => {
    db.insert(hookDefinitions)
      .values({
        id: 'hd1',
        name: 'pre-tool-use:builtin',
        triggerEvent: 'PreToolUse',
        executionType: 'proxy',
        actionType: 'observe',
        isBuiltin: true,
        createdAt: t,
      })
      .run()
    db.insert(hookInstances)
      .values({
        id: 'hi1',
        definitionId: 'hd1',
        scope: 'global',
        enabled: false,
        installedAt: t,
      })
      .run()
    const def = db.select().from(hookDefinitions).get()
    expect(def?.isBuiltin).toBe(true)
    const inst = db.select().from(hookInstances).get()
    expect(inst?.enabled).toBe(false)
  })

  it('provider_profiles: model_mappings JSON + auth_value text', () => {
    db.insert(providerProfiles)
      .values({
        id: 'pp1',
        name: 'MiniMax Production',
        providerType: 'custom',
        baseUrl: 'https://api.minimax.io/anthropic',
        authType: 'bearer',
        authValue: 'ENCRYPTED_PLACEHOLDER', // Sprint 13 will encrypt for real
        modelMappings: {
          sonnet: 'MiniMax-M2.7',
          opus: 'MiniMax-M2.7',
          haiku: 'MiniMax-M2.7',
        },
        extraEnv: { API_TIMEOUT_MS: '3000000' },
        scope: 'global',
        createdAt: t,
      })
      .run()
    const got = db.select().from(providerProfiles).get()
    expect(got?.modelMappings?.sonnet).toBe('MiniMax-M2.7')
    expect(got?.extraEnv?.['API_TIMEOUT_MS']).toBe('3000000')
    expect(got?.isActive).toBe(false)
  })

  it('concerns + deviations: nullable session_id + cascade FK', () => {
    db.insert(sessions).values({ id: 's5', status: 'active', startedAt: t }).run()
    db.insert(concerns)
      .values({
        id: 'c1',
        sessionId: 's5',
        category: 'risk',
        detail: 'x',
        status: 'open',
        createdAt: t,
      })
      .run()
    db.insert(deviations)
      .values({
        id: 'd1',
        sessionId: 's5',
        planned: 'A',
        actual: 'B',
        reason: 'reason',
        acknowledged: false,
        createdAt: t,
      })
      .run()
    expect(db.select().from(concerns).all()).toHaveLength(1)
    expect(db.select().from(deviations).all()).toHaveLength(1)

    // Delete session; cascade should clear children.
    db.delete(sessions).where(eq(sessions.id, 's5')).run()
    expect(db.select().from(concerns).all()).toHaveLength(0)
    expect(db.select().from(deviations).all()).toHaveLength(0)
  })
})

// Sprint 8D: file_cursors table + events ALTER
describe('file_cursors (Sprint 8D — Tracing)', () => {
  const t = 1_746_200_000_000

  it('file_cursors: insert with defaults + select round-trip', () => {
    db.insert(fileCursors)
      .values({
        jsonlPath: '/home/user/.claude/projects/proj1/transcript.jsonl',
        updatedAt: t,
      })
      .run()
    const got = db.select().from(fileCursors).get()
    expect(got?.jsonlPath).toBe('/home/user/.claude/projects/proj1/transcript.jsonl')
    expect(got?.byteOffset).toBe(0)
    expect(got?.parsedLinesCount).toBe(0)
    expect(got?.lastUuid).toBeNull()
    expect(got?.lastSeenSize).toBeNull()
    expect(got?.updatedAt).toBe(t)
  })

  it('file_cursors: update byte_offset + last_uuid (cursor advance)', () => {
    const path = '/home/user/.claude/projects/proj2/transcript.jsonl'
    db.insert(fileCursors).values({ jsonlPath: path, updatedAt: t }).run()
    db.update(fileCursors)
      .set({
        byteOffset: 4096,
        lastUuid: 'abc-def-123',
        parsedLinesCount: 42,
        lastSeenSize: 8192,
        updatedAt: t + 1000,
      })
      .where(eq(fileCursors.jsonlPath, path))
      .run()
    const got = db.select().from(fileCursors).where(eq(fileCursors.jsonlPath, path)).get()
    expect(got?.byteOffset).toBe(4096)
    expect(got?.lastUuid).toBe('abc-def-123')
    expect(got?.parsedLinesCount).toBe(42)
    expect(got?.lastSeenSize).toBe(8192)
  })

  it('file_cursors: path collision upsert (ON CONFLICT REPLACE)', () => {
    const path = '/home/user/.claude/projects/proj3/transcript.jsonl'
    db.insert(fileCursors).values({ jsonlPath: path, byteOffset: 100, updatedAt: t }).run()
    db.insert(fileCursors)
      .values({ jsonlPath: path, byteOffset: 200, updatedAt: t + 1 })
      .onConflictDoUpdate({
        target: fileCursors.jsonlPath,
        set: { byteOffset: 200, updatedAt: t + 1 },
      })
      .run()
    const rows = db.select().from(fileCursors).where(eq(fileCursors.jsonlPath, path)).all()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.byteOffset).toBe(200)
  })

  it('events: Sprint 8D columns byte_offset + source_jsonl_path are nullable for legacy rows', () => {
    // Insert a legacy event (no tracing columns) — should not fail
    db.insert(events).values({ eventType: 'session_started', payload: null, createdAt: t }).run()
    const legacyRow = db.select().from(events).get()
    expect(legacyRow?.byteOffset).toBeNull()
    expect(legacyRow?.sourceJsonlPath).toBeNull()
  })

  it('events: Sprint 8D columns accept tracing provenance values', () => {
    db.insert(events)
      .values({
        eventType: 'tool_call',
        payload: { tool: 'Bash' },
        createdAt: t,
        byteOffset: 12345,
        sourceJsonlPath: '/home/user/.claude/projects/proj/transcript.jsonl',
      })
      .run()
    const rows = db.select().from(events).all()
    const tracingRow = rows.find((r) => r.sourceJsonlPath !== null)
    expect(tracingRow?.byteOffset).toBe(12345)
    expect(tracingRow?.sourceJsonlPath).toBe('/home/user/.claude/projects/proj/transcript.jsonl')
  })
})
