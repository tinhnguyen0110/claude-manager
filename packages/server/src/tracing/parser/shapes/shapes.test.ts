/**
 * Tests for shape extractors + line-router.
 *
 * Real-fixture rule applies: uses real JSONL lines parsed from T1 fixtures.
 * Each extractor tested against at least one real fixture line.
 */

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { ParsedLine } from '../jsonl-incremental.js'
import { extractToolUse } from './assistant-tool-use.js'
import { extractText } from './assistant-text.js'
import { extractThinking } from './assistant-thinking.js'
import { extractTodoWrite, extractTodoWriteFromLine } from './todowrite.js'
import { extractCompactBoundary } from './system-compact.js'
import { routeLine } from '../line-router.js'

// ─── Fixture helpers ──────────────────────────────────────────────────────────

const FIXTURES = resolve(
  new URL(import.meta.url).pathname,
  '../../../../../test/fixtures/real-jsonl-transcripts',
)

function loadFixtureLines(name: string): ParsedLine[] {
  const path = resolve(FIXTURES, name)
  const content = readFileSync(path, 'utf-8')
  const lines: ParsedLine[] = []
  let byteOffset = 0
  for (const rawLine of content.split('\n')) {
    if (!rawLine.trim()) {
      byteOffset += Buffer.from('\n', 'utf-8').length
      continue
    }
    try {
      const raw = JSON.parse(rawLine) as Record<string, unknown>
      lines.push({
        uuid: typeof raw['uuid'] === 'string' ? raw['uuid'] : null,
        type: typeof raw['type'] === 'string' ? raw['type'] : 'unknown',
        raw,
        byteOffset,
      })
    } catch {
      /* skip */
    }
    byteOffset += Buffer.from(rawLine + '\n', 'utf-8').length
  }
  return lines
}

const SESSION_ID = 'test-session-001'

// ─── extractTodoWrite ──────────────────────────────────────────────────────────

describe('extractTodoWrite — real fixture: todowrite-tool-use.jsonl', () => {
  it('extracts 7 TaskInserts from a real TodoWrite tool_use item', () => {
    const lines = loadFixtureLines('todowrite-tool-use.jsonl')
    // First assistant line in fixture is a TodoWrite
    const assistantLine = lines.find(
      (l) =>
        l.type === 'assistant' &&
        Array.isArray((l.raw['message'] as Record<string, unknown>)?.['content']) &&
        ((l.raw['message'] as Record<string, unknown>)['content'] as unknown[]).some(
          (c: unknown) => (c as Record<string, unknown>)?.['name'] === 'TodoWrite',
        ),
    )
    expect(assistantLine).toBeDefined()

    const tasks = extractTodoWriteFromLine(assistantLine!, SESSION_ID)
    expect(tasks).toHaveLength(7) // fixture has 7 todos per entry
    expect(tasks[0]!.id).toBe(`${SESSION_ID}:todo:0`)
    expect(tasks[0]!.sessionId).toBe(SESSION_ID)
    expect(typeof tasks[0]!.title).toBe('string')
  })

  it('maps completed → done, pending → pending, in_progress → in_progress', () => {
    const lines = loadFixtureLines('todowrite-tool-use.jsonl')
    // Second TodoWrite in fixture has a mix of statuses (some completed)
    const assistantLines = lines.filter(
      (l) =>
        l.type === 'assistant' &&
        Array.isArray((l.raw['message'] as Record<string, unknown>)?.['content']) &&
        ((l.raw['message'] as Record<string, unknown>)['content'] as unknown[]).some(
          (c: unknown) => (c as Record<string, unknown>)?.['name'] === 'TodoWrite',
        ),
    )
    // Look for a TodoWrite with completed todos (2nd+ entry in fixture)
    let foundCompleted = false
    for (const line of assistantLines) {
      const tasks = extractTodoWriteFromLine(line, SESSION_ID)
      if (tasks.some((t) => t.status === 'done')) {
        foundCompleted = true
        // Verify no task has status 'completed' (should be mapped to 'done')
        expect(tasks.every((t) => t.status !== 'completed')).toBe(true)
        break
      }
    }
    expect(foundCompleted).toBe(true)
  })

  it('returns empty array for non-TodoWrite tool_use item', () => {
    const fakeItem = { type: 'tool_use', name: 'Bash', input: { command: 'ls' } }
    const result = extractTodoWrite(fakeItem, SESSION_ID, Date.now())
    expect(result).toHaveLength(0)
  })

  it('returns empty array when todos is not an array (malformed input)', () => {
    const fakeItem = { type: 'tool_use', name: 'TodoWrite', input: { todos: 'not-an-array' } }
    const result = extractTodoWrite(fakeItem, SESSION_ID, Date.now())
    expect(result).toHaveLength(0)
  })
})

// ─── extractCompactBoundary ───────────────────────────────────────────────────

describe('extractCompactBoundary — real fixture: postcompact-boundary.jsonl', () => {
  it('extracts compact_boundary event with full compactMetadata preserved', () => {
    const lines = loadFixtureLines('postcompact-boundary.jsonl')
    const sysLine = lines.find(
      (l) => l.type === 'system' && l.raw['subtype'] === 'compact_boundary',
    )
    expect(sysLine).toBeDefined()

    const ev = extractCompactBoundary(sysLine!, SESSION_ID)
    expect(ev).not.toBeNull()
    expect(ev!.eventType).toBe('compact_boundary')
    expect(ev!.sessionId).toBe(SESSION_ID)
    const meta = ev!.payload as Record<string, unknown>
    expect(meta).toHaveProperty('trigger')
    expect(meta).toHaveProperty('preTokens')
    expect(meta).toHaveProperty('durationMs')
    expect(meta).toHaveProperty('preCompactDiscoveredTools')
    expect(Array.isArray(meta['preCompactDiscoveredTools'])).toBe(true)
  })

  it('returns null for non-system line', () => {
    const userLine: ParsedLine = { uuid: 'u1', type: 'user', raw: { type: 'user' }, byteOffset: 0 }
    expect(extractCompactBoundary(userLine, SESSION_ID)).toBeNull()
  })

  it('returns null for system line without compact_boundary subtype', () => {
    const sysLine: ParsedLine = {
      uuid: 's1',
      type: 'system',
      raw: { type: 'system', subtype: 'other' },
      byteOffset: 0,
    }
    expect(extractCompactBoundary(sysLine, SESSION_ID)).toBeNull()
  })
})

// ─── extractText ──────────────────────────────────────────────────────────────

describe('extractText — real fixture: large-line-bash-stress.jsonl', () => {
  it('extracts text events from assistant lines in large-line fixture', () => {
    const lines = loadFixtureLines('large-line-bash-stress.jsonl')
    const assistantLinesWithText = lines.filter((l) => {
      if (l.type !== 'assistant') return false
      const content = (l.raw['message'] as Record<string, unknown>)?.['content']
      return (
        Array.isArray(content) &&
        (content as unknown[]).some(
          (c: unknown) => (c as Record<string, unknown>)?.['type'] === 'text',
        )
      )
    })
    expect(assistantLinesWithText.length).toBeGreaterThan(0)
    const events = extractText(assistantLinesWithText[0]!, SESSION_ID)
    expect(events.length).toBeGreaterThan(0)
    expect(events[0]!.eventType).toBe('assistant_text')
    const payload = events[0]!.payload as Record<string, unknown>
    expect(typeof payload['text']).toBe('string')
  })

  it('returns empty array for user line', () => {
    const userLine: ParsedLine = {
      uuid: 'u1',
      type: 'user',
      raw: { type: 'user', message: { content: [] } },
      byteOffset: 0,
    }
    expect(extractText(userLine, SESSION_ID)).toHaveLength(0)
  })
})

// ─── extractThinking ─────────────────────────────────────────────────────────

describe('extractThinking — real fixture: multi-iteration-usage.jsonl', () => {
  it('extracts thinking events including empty thinking field', () => {
    const lines = loadFixtureLines('multi-iteration-usage.jsonl')
    const thinkingLines = lines.filter((l) => {
      if (l.type !== 'assistant') return false
      const content = (l.raw['message'] as Record<string, unknown>)?.['content']
      return (
        Array.isArray(content) &&
        (content as unknown[]).some(
          (c: unknown) => (c as Record<string, unknown>)?.['type'] === 'thinking',
        )
      )
    })
    expect(thinkingLines.length).toBeGreaterThan(0)

    const events = extractThinking(thinkingLines[0]!, SESSION_ID)
    expect(events.length).toBeGreaterThan(0)
    expect(events[0]!.eventType).toBe('assistant_thinking')
    const payload = events[0]!.payload as Record<string, unknown>
    // thinking may be empty string — that's valid (redacted post-submit)
    expect(typeof payload['thinking']).toBe('string')
    expect(typeof payload['signature']).toBe('string')
  })
})

// ─── extractToolUse ───────────────────────────────────────────────────────────

describe('extractToolUse — real fixture: large-line-bash-stress.jsonl', () => {
  it('extracts ToolCallInsert for non-TodoWrite tool_use items', () => {
    const lines = loadFixtureLines('large-line-bash-stress.jsonl')
    const toolUseLine = lines.find((l) => {
      if (l.type !== 'assistant') return false
      const content = (l.raw['message'] as Record<string, unknown>)?.['content']
      return (
        Array.isArray(content) &&
        (content as unknown[]).some(
          (c: unknown) => (c as Record<string, unknown>)?.['type'] === 'tool_use',
        )
      )
    })
    expect(toolUseLine).toBeDefined()

    const toolCalls = extractToolUse(toolUseLine!, SESSION_ID)
    expect(toolCalls.length).toBeGreaterThan(0)
    expect(toolCalls[0]!.sessionId).toBe(SESSION_ID)
    expect(typeof toolCalls[0]!.toolName).toBe('string')
    expect(toolCalls[0]!.status).toBe('pending')
    expect(toolCalls[0]!.output).toBeNull()
  })
})

// ─── Line router ─────────────────────────────────────────────────────────────

describe('routeLine', () => {
  it('user line → events with user_message eventType', () => {
    const line: ParsedLine = {
      uuid: 'u1',
      type: 'user',
      raw: {
        type: 'user',
        uuid: 'u1',
        timestamp: '2026-05-02T00:00:00.000Z',
        message: { role: 'user', content: 'hello' },
      },
      byteOffset: 0,
    }
    const { events, toolCalls, tasks } = routeLine(line, SESSION_ID)
    expect(events).toHaveLength(1)
    expect(events[0]!.eventType).toBe('user_message')
    expect(toolCalls).toHaveLength(0)
    expect(tasks).toHaveLength(0)
  })

  it('assistant line with text → assistant_message + assistant_text events', () => {
    const line: ParsedLine = {
      uuid: 'a1',
      type: 'assistant',
      raw: {
        type: 'assistant',
        uuid: 'a1',
        timestamp: '2026-05-02T00:00:00.000Z',
        message: { role: 'assistant', content: [{ type: 'text', text: 'hello world' }] },
      },
      byteOffset: 0,
    }
    const { events, toolCalls, tasks } = routeLine(line, SESSION_ID)
    expect(events.map((e) => e.eventType)).toContain('assistant_message')
    expect(events.map((e) => e.eventType)).toContain('assistant_text')
    expect(toolCalls).toHaveLength(0)
    expect(tasks).toHaveLength(0)
  })

  it('assistant line with tool_use → assistant_message + ToolCallInsert', () => {
    const line: ParsedLine = {
      uuid: 'a2',
      type: 'assistant',
      raw: {
        type: 'assistant',
        uuid: 'a2',
        timestamp: '2026-05-02T00:00:00.000Z',
        message: {
          role: 'assistant',
          content: [{ type: 'tool_use', id: 'toolu_01', name: 'Bash', input: { command: 'ls' } }],
        },
      },
      byteOffset: 0,
    }
    const { events, toolCalls, tasks } = routeLine(line, SESSION_ID)
    expect(events.some((e) => e.eventType === 'assistant_message')).toBe(true)
    expect(toolCalls).toHaveLength(1)
    expect(toolCalls[0]!.toolName).toBe('Bash')
    expect(tasks).toHaveLength(0)
  })

  it('assistant line with TodoWrite → tasks emitted, not in toolCalls', () => {
    const line: ParsedLine = {
      uuid: 'a3',
      type: 'assistant',
      raw: {
        type: 'assistant',
        uuid: 'a3',
        timestamp: '2026-05-02T00:00:00.000Z',
        message: {
          role: 'assistant',
          content: [
            {
              type: 'tool_use',
              id: 'toolu_02',
              name: 'TodoWrite',
              input: { todos: [{ content: 'Do thing', status: 'pending', activeForm: 'Doing' }] },
            },
          ],
        },
      },
      byteOffset: 0,
    }
    const { events, toolCalls, tasks } = routeLine(line, SESSION_ID)
    expect(tasks).toHaveLength(1)
    expect(tasks[0]!.title).toBe('Do thing')
    // TodoWrite should NOT appear in toolCalls
    expect(toolCalls.every((tc) => tc.toolName !== 'TodoWrite')).toBe(true)
  })

  it('system/compact_boundary line → compact_boundary event', () => {
    const line: ParsedLine = {
      uuid: 's1',
      type: 'system',
      raw: {
        type: 'system',
        subtype: 'compact_boundary',
        uuid: 's1',
        timestamp: '2026-05-02T00:00:00.000Z',
        compactMetadata: { trigger: 'manual', preTokens: 100, postTokens: 50 },
      },
      byteOffset: 0,
    }
    const { events } = routeLine(line, SESSION_ID)
    expect(events).toHaveLength(1)
    expect(events[0]!.eventType).toBe('compact_boundary')
  })

  it('system line (non-compact) → system_<subtype> event', () => {
    const line: ParsedLine = {
      uuid: null,
      type: 'system',
      raw: { type: 'system', subtype: 'init', timestamp: '2026-05-02T00:00:00.000Z' },
      byteOffset: 0,
    }
    const { events } = routeLine(line, SESSION_ID)
    expect(events[0]!.eventType).toBe('system_init')
  })

  it('meta passthrough types → meta_<type> event', () => {
    for (const t of [
      'attachment',
      'permission-mode',
      'last-prompt',
      'agent-setting',
      'ai-title',
      'queue-operation',
    ] as const) {
      const line: ParsedLine = {
        uuid: null,
        type: t,
        raw: { type: t, timestamp: '2026-05-02T00:00:00.000Z' },
        byteOffset: 0,
      }
      const { events } = routeLine(line, SESSION_ID)
      expect(events[0]!.eventType).toBe(`meta_${t}`)
    }
  })

  it('unknown type → unknown_<type> passthrough', () => {
    const line: ParsedLine = {
      uuid: 'x1',
      type: 'future-type-v999',
      raw: { type: 'future-type-v999', uuid: 'x1' },
      byteOffset: 0,
    }
    const { events } = routeLine(line, SESSION_ID)
    expect(events[0]!.eventType).toBe('unknown_future-type-v999')
  })
})

// ─── Router: real fixture coverage ────────────────────────────────────────────

describe('routeLine — real fixture: postcompact-boundary.jsonl (system compact)', () => {
  it('routes compact_boundary line to compact_boundary event with full metadata', () => {
    const lines = loadFixtureLines('postcompact-boundary.jsonl')
    const sysLine = lines.find(
      (l) => l.type === 'system' && l.raw['subtype'] === 'compact_boundary',
    )
    expect(sysLine).toBeDefined()

    const { events } = routeLine(sysLine!, SESSION_ID)
    expect(events[0]!.eventType).toBe('compact_boundary')
    const meta = events[0]!.payload as Record<string, unknown>
    expect(Array.isArray(meta['preCompactDiscoveredTools'])).toBe(true)
    expect((meta['preCompactDiscoveredTools'] as string[]).length).toBeGreaterThan(0)
  })
})

describe('routeLine — real fixture: todowrite-tool-use.jsonl (TodoWrite)', () => {
  it('routes TodoWrite assistant line to tasks[] and assistant_message event', () => {
    const lines = loadFixtureLines('todowrite-tool-use.jsonl')
    const todoLine = lines.find(
      (l) =>
        l.type === 'assistant' &&
        Array.isArray((l.raw['message'] as Record<string, unknown>)?.['content']) &&
        ((l.raw['message'] as Record<string, unknown>)['content'] as unknown[]).some(
          (c: unknown) => (c as Record<string, unknown>)?.['name'] === 'TodoWrite',
        ),
    )
    expect(todoLine).toBeDefined()

    const { events, toolCalls, tasks } = routeLine(todoLine!, SESSION_ID)
    expect(tasks.length).toBeGreaterThan(0)
    expect(events.some((e) => e.eventType === 'assistant_message')).toBe(true)
    expect(toolCalls.every((tc) => tc.toolName !== 'TodoWrite')).toBe(true)
  })
})
