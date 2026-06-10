/**
 * Tests for cursors.ts + cold-start-catchup.ts
 *
 * Real-fixture rule: coldStartCatchup integration test uses T1 JSONL fixtures.
 * Synthetic tmpdir pattern for watcher tests (avoid touching ~/.claude/projects/).
 */

import { describe, it, expect, beforeEach, afterEach } from 'bun:test'
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  mkdirSync,
  statSync,
  appendFileSync,
  copyFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createDb, type CcmDb } from '../../db/index.js'
import { events, fileCursors, tasks } from '../../db/schema.js'
import { eq } from 'drizzle-orm'
import { getCursor, getAllCursors, deleteCursor } from './cursors.js'
import { coldStartCatchup } from './cold-start-catchup.js'
import { parseIncremental } from '../parser/jsonl-incremental.js'
import { routeLine } from '../parser/line-router.js'
import pino from 'pino'

const SILENT_LOGGER = pino({ level: 'silent' })
const FIXTURES = resolve(
  new URL(import.meta.url).pathname,
  '../../../../test/fixtures/real-jsonl-transcripts',
)

let handle: ReturnType<typeof createDb>
let db: CcmDb
let tmpDir: string

beforeEach(() => {
  handle = createDb(':memory:')
  db = handle.db
  tmpDir = mkdtempSync(join(tmpdir(), 'ccm-t6-test-'))
})

afterEach(() => {
  handle.close()
  rmSync(tmpDir, { recursive: true, force: true })
})

// ─── cursors helpers ─────────────────────────────────────────────────────────

describe('getCursor', () => {
  it('returns null for unknown path', () => {
    expect(getCursor(db, '/nonexistent/path.jsonl')).toBeNull()
  })

  it('returns CursorRow after applyParseResult creates cursor', async () => {
    const path = join(FIXTURES, 'postcompact-boundary.jsonl')
    const { applyParseResult } = await import('./db-writer.js')
    const parseResult = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })
    applyParseResult(db, parseResult, 'session-1', path)

    const cursor = getCursor(db, path)
    expect(cursor).not.toBeNull()
    expect(cursor!.jsonlPath).toBe(path)
    expect(cursor!.byteOffset).toBeGreaterThan(0)
    expect(cursor!.lastSeenSize).toBeGreaterThan(0)
  })
})

describe('getAllCursors', () => {
  it('returns empty array when no cursors', () => {
    expect(getAllCursors(db)).toHaveLength(0)
  })
})

describe('deleteCursor', () => {
  it('removes cursor row', async () => {
    const path = join(FIXTURES, 'postcompact-boundary.jsonl')
    const { applyParseResult } = await import('./db-writer.js')
    const parseResult = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })
    applyParseResult(db, parseResult, 'session-1', path)

    expect(getCursor(db, path)).not.toBeNull()
    deleteCursor(db, path)
    expect(getCursor(db, path)).toBeNull()
  })
})

// ─── coldStartCatchup ─────────────────────────────────────────────────────────

const baseOpts = () => ({
  rootDir: tmpDir,
  db,
  parser: parseIncremental,
  router: routeLine,
  logger: SILENT_LOGGER,
})

describe('coldStartCatchup — edge cases', () => {
  it('returns 0 counts for missing rootDir', async () => {
    const result = await coldStartCatchup({
      ...baseOpts(),
      rootDir: '/does-not-exist-xyz-abc-catchup',
    })
    expect(result.filesScanned).toBe(0)
    expect(result.filesParsed).toBe(0)
    expect(result.errors).toHaveLength(0)
  })

  it('returns 0 counts for empty rootDir (no jsonl files)', async () => {
    const result = await coldStartCatchup(baseOpts())
    expect(result.filesScanned).toBe(0)
    expect(result.filesParsed).toBe(0)
  })

  it('skips .meta.json files', async () => {
    writeFileSync(join(tmpDir, 'session.meta.json'), '{}')
    const result = await coldStartCatchup(baseOpts())
    expect(result.filesScanned).toBe(0) // .meta.json not a .jsonl file
  })
})

describe('coldStartCatchup — real fixture integration', () => {
  it('ingests postcompact-boundary.jsonl fixture into DB', async () => {
    // Copy fixture to tmpDir so catchup discovers it
    const fixtureSrc = join(FIXTURES, 'postcompact-boundary.jsonl')
    const dest = join(tmpDir, '8a76475a-84ca-4d54-8ee2-756eb3345a57.jsonl')
    copyFileSync(fixtureSrc, dest)

    const result = await coldStartCatchup(baseOpts())

    expect(result.filesScanned).toBe(1)
    expect(result.filesParsed).toBe(1)
    expect(result.totalEventsInserted).toBeGreaterThan(0)
    expect(result.errors).toHaveLength(0)

    // Cursor should now be in DB
    const cursor = getCursor(db, dest)
    expect(cursor).not.toBeNull()
    expect(cursor!.byteOffset).toBe(statSync(dest).size)
  })

  it('second catchup skips already-processed files (cursor up-to-date)', async () => {
    const fixtureSrc = join(FIXTURES, 'postcompact-boundary.jsonl')
    const dest = join(tmpDir, '8a76475a-84ca-4d54-8ee2-756eb3345a57.jsonl')
    copyFileSync(fixtureSrc, dest)

    const r1 = await coldStartCatchup(baseOpts())
    expect(r1.filesParsed).toBe(1)

    // Second run — nothing new
    const r2 = await coldStartCatchup(baseOpts())
    expect(r2.filesSkipped).toBe(1)
    expect(r2.filesParsed).toBe(0)
    expect(r2.totalEventsInserted).toBe(0)
  })

  it('picks up new lines appended since last catchup', async () => {
    const fixtureSrc = join(FIXTURES, 'postcompact-boundary.jsonl')
    const dest = join(tmpDir, 'session-append.jsonl')
    copyFileSync(fixtureSrc, dest)

    // First catchup
    await coldStartCatchup(baseOpts())
    const cursor1 = getCursor(db, dest)!

    // Append new line
    appendFileSync(
      dest,
      JSON.stringify({
        type: 'user',
        uuid: 'new-u1',
        message: { role: 'user', content: 'hello' },
      }) + '\n',
    )

    // Second catchup — should pick up only the new line
    const r2 = await coldStartCatchup(baseOpts())
    expect(r2.filesParsed).toBe(1)
    expect(r2.totalLinesIngested).toBe(1)

    const cursor2 = getCursor(db, dest)!
    expect(cursor2.byteOffset).toBeGreaterThan(cursor1.byteOffset)
  })

  it('subagent companion file ingested with parentSessionId + _agent_id in payload', async () => {
    // Create subagent dir structure: <encoded>/<parentUuid>/subagents/agent-<id>.jsonl
    const encoded = '-test-project'
    const parentUuid = '53d343d9-df39-4632-94de-9e862c42a525'
    const agentId = 'ab97a5d0798bcc8a5'
    const subagentsDir = join(tmpDir, encoded, parentUuid, 'subagents')
    mkdirSync(subagentsDir, { recursive: true })

    const companionSrc = join(FIXTURES, '53d343d9-subagents', 'agent-ab97a5d0798bcc8a5.jsonl')
    const companionDest = join(subagentsDir, `agent-${agentId}.jsonl`)
    copyFileSync(companionSrc, companionDest)

    const result = await coldStartCatchup(baseOpts())
    expect(result.filesScanned).toBe(1)
    expect(result.filesParsed).toBe(1)

    // Events should have _agent_id in payload + parentSessionId as sessionId
    const dbEvents = db.select().from(events).all()
    expect(dbEvents.length).toBeGreaterThan(0)
    const ev = dbEvents[0]!
    expect(ev.sessionId).toBe(parentUuid)
    const payload = ev.payload as Record<string, unknown>
    expect(payload['_agent_id']).toBe(agentId)
  })
})
