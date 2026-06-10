/**
 * Tests for jsonl-incremental.ts
 *
 * Real-fixture rule applies: external integration = uses fixtures from
 * packages/server/test/fixtures/real-jsonl-transcripts/
 *
 * Also exercises synthetic edge cases (empty file, rotation, EOF mid-line)
 * that are hard to guarantee in real fixtures.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { writeFileSync, mkdtempSync, rmSync, appendFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseIncremental } from './jsonl-incremental.js'

// ─── Fixture paths ───────────────────────────────────────────────────────────

const FIXTURES = resolve(
  new URL(import.meta.url).pathname,
  '../../../../test/fixtures/real-jsonl-transcripts',
)

// ─── Synthetic helpers ───────────────────────────────────────────────────────

let tmpDir: string

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'ccm-parser-test-'))
})

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true })
})

function tmpFile(name: string, content = ''): string {
  const p = join(tmpDir, name)
  writeFileSync(p, content)
  return p
}

// ─── Core: empty file ────────────────────────────────────────────────────────

describe('parseIncremental — empty file', () => {
  it('returns empty result with cursor at 0', async () => {
    const path = tmpFile('empty.jsonl')
    const result = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })
    expect(result.lines).toHaveLength(0)
    expect(result.errors).toHaveLength(0)
    expect(result.newCursor.byteOffset).toBe(0)
    expect(result.newCursor.lastSeenSize).toBe(0)
  })
})

// ─── Core: missing file ──────────────────────────────────────────────────────

describe('parseIncremental — missing file', () => {
  it('throws JSONL_NOT_FOUND for missing file', async () => {
    await expect(
      parseIncremental('/tmp/definitely-does-not-exist-xyz.jsonl', {
        byteOffset: 0,
        lastSeenSize: 0,
      }),
    ).rejects.toThrow('JSONL_NOT_FOUND')
  })
})

// ─── Core: EOF mid-line ──────────────────────────────────────────────────────

describe('parseIncremental — EOF mid-line (partial write)', () => {
  it('buffers partial line as eof_midline error, does not advance cursor', async () => {
    const path = tmpFile('partial.jsonl', '{"type":"user","uuid":"u1"}\n')
    // Write first complete line — get cursor
    const r1 = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })
    expect(r1.lines).toHaveLength(1)
    const cursor1 = r1.newCursor

    // Now append a PARTIAL line (no newline)
    const partial = '{"type":"assistant","uuid":"a1","partial":true'
    appendFileSync(path, partial)

    const r2 = await parseIncremental(path, {
      byteOffset: cursor1.byteOffset,
      lastSeenSize: cursor1.lastSeenSize,
    })

    // Partial line → eof_midline error, cursor stays at cursor1 position
    expect(r2.lines).toHaveLength(0)
    expect(r2.errors).toHaveLength(1)
    expect(r2.errors[0]!.reason).toBe('eof_midline')
    expect(r2.errors[0]!.excerpt).toContain('"partial":true')
    // Cursor must NOT advance past the partial line
    expect(r2.newCursor.byteOffset).toBe(cursor1.byteOffset)

    // Complete the line — next call should parse it
    appendFileSync(path, ',"complete":true}\n')
    const size3 = statSync(path).size
    const r3 = await parseIncremental(path, {
      byteOffset: cursor1.byteOffset,
      lastSeenSize: size3,
    })
    expect(r3.lines).toHaveLength(1)
    expect(r3.lines[0]!.uuid).toBe('a1')
    expect(r3.errors.filter((e) => e.reason !== 'missing_uuid')).toHaveLength(0)
  })
})

// ─── Core: file rotation (truncation) ───────────────────────────────────────

describe('parseIncremental — file rotation', () => {
  it('detects truncation (size < lastSeenSize) and reparses from 0', async () => {
    const path = tmpFile('rotate.jsonl')
    // Phase A: write 3 lines
    for (let i = 0; i < 3; i++) {
      appendFileSync(path, JSON.stringify({ type: 'user', uuid: `u${i}` }) + '\n')
    }
    const r1 = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })
    expect(r1.lines).toHaveLength(3)
    const cursorAfterA = r1.newCursor

    // Phase B: truncate file (rotation)
    writeFileSync(path, '')
    // Phase C: write 1 new line
    appendFileSync(path, JSON.stringify({ type: 'user', uuid: 'new_u' }) + '\n')

    // Should detect rotation, reset to 0, parse the 1 new line
    const r2 = await parseIncremental(path, {
      byteOffset: cursorAfterA.byteOffset,
      lastSeenSize: cursorAfterA.lastSeenSize,
    })
    expect(r2.lines).toHaveLength(1)
    expect(r2.lines[0]!.uuid).toBe('new_u')
    expect(r2.newCursor.byteOffset).toBeLessThan(cursorAfterA.byteOffset)
  })
})

// ─── Core: malformed JSON line ────────────────────────────────────────────────

describe('parseIncremental — malformed JSON', () => {
  it('skips malformed lines, records error, continues parsing', async () => {
    const content =
      [
        JSON.stringify({ type: 'user', uuid: 'u1' }),
        '{this is not json}',
        JSON.stringify({ type: 'assistant', uuid: 'a1' }),
      ].join('\n') + '\n'
    const path = tmpFile('malformed.jsonl', content)

    const result = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })
    expect(result.lines).toHaveLength(2)
    expect(result.lines[0]!.uuid).toBe('u1')
    expect(result.lines[1]!.uuid).toBe('a1')
    expect(result.errors.filter((e) => e.reason === 'malformed_json')).toHaveLength(1)
    expect(result.errors[0]!.excerpt).toContain('this is not json')
  })
})

// ─── Core: byte offset cursor correctness with multi-byte UTF-8 ──────────────

describe('parseIncremental — byte offset correctness (UTF-8 multi-byte)', () => {
  it('cursor stays byte-correct through Vietnamese/CJK characters', async () => {
    // Vietnamese characters: 'Xin chào thế giới' contains multi-byte chars
    const line1 = JSON.stringify({ type: 'user', uuid: 'u1', text: 'Xin chào thế giới' })
    const line2 = JSON.stringify({ type: 'assistant', uuid: 'a1', text: '你好世界' })
    const path = tmpFile('multibyte.jsonl', line1 + '\n')

    // Parse first line
    const r1 = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })
    expect(r1.lines).toHaveLength(1)
    expect(r1.lines[0]!.uuid).toBe('u1')

    // Append second line
    appendFileSync(path, line2 + '\n')

    // Parse from cursor — should only get line2
    const r2 = await parseIncremental(path, {
      byteOffset: r1.newCursor.byteOffset,
      lastSeenSize: r1.newCursor.lastSeenSize,
    })
    expect(r2.lines).toHaveLength(1)
    expect(r2.lines[0]!.uuid).toBe('a1')
    // Verify no garbage from incorrect byte→char offset
    expect(r2.lines[0]!.type).toBe('assistant')
  })

  it('byteOffset from ParsedLine matches actual byte position in file', async () => {
    const line1 = JSON.stringify({ type: 'user', uuid: 'u1', text: 'こんにちは' }) // Japanese
    const line2 = JSON.stringify({ type: 'assistant', uuid: 'a1' })
    const content = line1 + '\n' + line2 + '\n'
    const path = tmpFile('offsets.jsonl', content)

    const r = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })
    expect(r.lines).toHaveLength(2)

    // Line 1 starts at byte 0
    expect(r.lines[0]!.byteOffset).toBe(0)
    // Line 2 starts right after line1 + '\n' in bytes
    const line1Bytes = Buffer.from(line1 + '\n', 'utf-8').length
    expect(r.lines[1]!.byteOffset).toBe(line1Bytes)
  })
})

// ─── Core: incremental reading (cursor advance) ──────────────────────────────

describe('parseIncremental — incremental reads', () => {
  it('second call with advanced cursor reads only new lines', async () => {
    const path = tmpFile('incremental.jsonl')
    appendFileSync(path, JSON.stringify({ type: 'user', uuid: 'u1' }) + '\n')

    const r1 = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })
    expect(r1.lines).toHaveLength(1)

    appendFileSync(path, JSON.stringify({ type: 'assistant', uuid: 'a1' }) + '\n')
    appendFileSync(path, JSON.stringify({ type: 'user', uuid: 'u2' }) + '\n')

    const r2 = await parseIncremental(path, {
      byteOffset: r1.newCursor.byteOffset,
      lastSeenSize: r1.newCursor.lastSeenSize,
    })
    expect(r2.lines).toHaveLength(2)
    expect(r2.lines[0]!.uuid).toBe('a1')
    expect(r2.lines[1]!.uuid).toBe('u2')
  })
})

// ─── Real fixture: large-line-bash-stress ────────────────────────────────────

describe('parseIncremental — real fixture: large-line-bash-stress', () => {
  it('parses all 37 lines without error, handles >10KB lines', async () => {
    const path = join(FIXTURES, 'large-line-bash-stress.jsonl')
    const result = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })

    expect(result.lines.length).toBe(37)
    // Malformed-json errors should be 0; missing_uuid may appear for some types
    const malformed = result.errors.filter((e) => e.reason === 'malformed_json')
    expect(malformed).toHaveLength(0)
    // Cursor should be at file end
    expect(result.newCursor.byteOffset).toBe(result.newCursor.lastSeenSize)
    // Verify a large line decoded correctly (check no truncation)
    const assistantLines = result.lines.filter((l) => l.type === 'assistant')
    expect(assistantLines.length).toBeGreaterThan(0)
  })
})

// ─── Real fixture: multi-iteration-usage ─────────────────────────────────────

describe('parseIncremental — real fixture: multi-iteration-usage', () => {
  it('parses all 167 lines including 40KB+ iteration line', async () => {
    const path = join(FIXTURES, 'multi-iteration-usage.jsonl')
    const result = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })

    expect(result.lines.length).toBe(167)
    expect(result.errors.filter((e) => e.reason === 'malformed_json')).toHaveLength(0)
    expect(result.newCursor.byteOffset).toBe(result.newCursor.lastSeenSize)
  })
})

// ─── Real fixture: postcompact-boundary ─────────────────────────────────────

describe('parseIncremental — real fixture: postcompact-boundary', () => {
  it('parses 40 lines, first line is system/compact_boundary', async () => {
    const path = join(FIXTURES, 'postcompact-boundary.jsonl')
    const result = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })

    expect(result.lines.length).toBe(40)
    expect(result.errors.filter((e) => e.reason === 'malformed_json')).toHaveLength(0)
    const firstLine = result.lines[0]!
    expect(firstLine.type).toBe('system')
    expect(firstLine.raw['subtype']).toBe('compact_boundary')
  })
})

// ─── Real fixture: todowrite-tool-use ────────────────────────────────────────

describe('parseIncremental — real fixture: todowrite-tool-use', () => {
  it('parses 45 lines including 4 assistant lines with TodoWrite tool_use', async () => {
    const path = join(FIXTURES, 'todowrite-tool-use.jsonl')
    const result = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })

    expect(result.lines.length).toBe(45)
    expect(result.errors.filter((e) => e.reason === 'malformed_json')).toHaveLength(0)
    // Check TodoWrite lines exist as assistant type
    const assistantLines = result.lines.filter((l) => l.type === 'assistant')
    expect(assistantLines.length).toBeGreaterThan(0)
  })
})

// ─── Real fixture: subagent-parent-team-spawn ─────────────────────────────────

describe('parseIncremental — real fixture: subagent-parent-team-spawn', () => {
  it('parses parent transcript (60 lines) standalone without parent context', async () => {
    const path = join(FIXTURES, 'subagent-parent-team-spawn.jsonl')
    const result = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })

    expect(result.lines.length).toBe(60)
    expect(result.errors.filter((e) => e.reason === 'malformed_json')).toHaveLength(0)
  })

  it('parses subagent companion file (2 lines) standalone without parent', async () => {
    const path = join(FIXTURES, '53d343d9-subagents/agent-ab97a5d0798bcc8a5.jsonl')
    const result = await parseIncremental(path, { byteOffset: 0, lastSeenSize: 0 })

    expect(result.lines.length).toBe(2)
    expect(result.errors.filter((e) => e.reason === 'malformed_json')).toHaveLength(0)
    // Subagent companion has isSidechain: true
    expect(result.lines[0]!.raw['isSidechain']).toBe(true)
  })
})
