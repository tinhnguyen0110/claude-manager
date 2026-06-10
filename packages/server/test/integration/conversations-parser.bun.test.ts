/**
 * Sprint 36 T36-6 — Real-fixture parser tests.
 *
 * Uses the captured conversation-small.jsonl from real ~/.claude/projects/.
 * Verifies:
 *   - parseLine handles meta lines (agent-setting/permission-mode) gracefully → null
 *   - parseLine extracts user + assistant + content blocks correctly
 *   - streamConversation iterates without crash on real data
 *   - summarizeConversation produces sane summary
 *   - malformed JSON line skipped + logged, never throws
 */

import { describe, expect, it } from 'bun:test'
import { join } from 'node:path'
import { writeFile, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import {
  parseLine,
  streamConversation,
  summarizeConversation,
} from '../../src/conversations/parser.js'

const FIXTURE = join(
  import.meta.dir,
  '..',
  'fixtures',
  'real-jsonl-transcripts',
  'conversation-small.jsonl',
)

describe('parseLine — line type discrimination', () => {
  it('returns null for empty lines', () => {
    expect(parseLine('')).toBe(null)
    expect(parseLine('   ')).toBe(null)
  })

  it('returns null for malformed JSON (no throw)', () => {
    expect(parseLine('not json')).toBe(null)
    expect(parseLine('{broken')).toBe(null)
  })

  it('returns null for meta lines without message field', () => {
    const agentSetting = JSON.stringify({
      type: 'agent-setting',
      agentSetting: 'general-purpose',
      sessionId: 'abc',
    })
    expect(parseLine(agentSetting)).toBe(null)

    const permMode = JSON.stringify({
      type: 'permission-mode',
      permissionMode: 'bypassPermissions',
      sessionId: 'abc',
    })
    expect(parseLine(permMode)).toBe(null)
  })

  it('parses a user message with string content', () => {
    const line = JSON.stringify({
      type: 'user',
      message: { role: 'user', content: 'hello world' },
      timestamp: '2026-05-03T00:00:00Z',
      uuid: 'u1',
    })
    const msg = parseLine(line)
    expect(msg).not.toBe(null)
    expect(msg?.role).toBe('user')
    expect(msg?.content).toBe('hello world')
    expect(msg?.timestamp).toBe('2026-05-03T00:00:00Z')
  })

  it('parses an assistant message with array content + tool_use', () => {
    const line = JSON.stringify({
      type: 'assistant',
      message: {
        model: 'claude-sonnet-4-6',
        role: 'assistant',
        content: [
          { type: 'text', text: 'I will run a command.' },
          { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } },
        ],
        usage: { input_tokens: 100, output_tokens: 25 },
      },
      timestamp: '2026-05-03T00:00:01Z',
      uuid: 'a1',
    })
    const msg = parseLine(line)
    expect(msg?.role).toBe('assistant')
    expect(msg?.content).toContain('I will run a command.')
    expect(msg?.tools).toEqual(['Bash'])
    expect(msg?.model).toBe('claude-sonnet-4-6')
    expect(msg?.tokenInput).toBe(100)
    expect(msg?.tokenOutput).toBe(25)
  })

  it('coerces unknown role to "unknown"', () => {
    const line = JSON.stringify({
      type: 'orchestrator',
      message: { role: 'orchestrator', content: 'meta' },
      timestamp: '2026-05-03T00:00:00Z',
    })
    const msg = parseLine(line)
    expect(msg?.role).toBe('unknown')
  })

  it('extracts thinking blocks into content', () => {
    const line = JSON.stringify({
      type: 'assistant',
      message: {
        role: 'assistant',
        content: [
          { type: 'thinking', thinking: 'Let me reason about this.' },
          { type: 'text', text: 'OK done.' },
        ],
      },
      timestamp: '2026-05-03T00:00:00Z',
    })
    const msg = parseLine(line)
    expect(msg?.content).toContain('Let me reason about this.')
    expect(msg?.content).toContain('OK done.')
  })
})

describe('streamConversation — real fixture', () => {
  it('iterates real fixture without throwing', async () => {
    let count = 0
    for await (const _msg of streamConversation(FIXTURE)) {
      count++
    }
    expect(count).toBeGreaterThan(0)
  })

  it('skips meta lines (agent-setting, permission-mode)', async () => {
    const messages: { role: string }[] = []
    for await (const msg of streamConversation(FIXTURE)) {
      messages.push({ role: msg.role })
    }
    // No 'agent-setting' or 'permission-mode' should leak through as a role
    expect(messages.every((m) => m.role !== 'agent-setting')).toBe(true)
    expect(messages.every((m) => m.role !== 'permission-mode')).toBe(true)
  })
})

describe('summarizeConversation — real fixture', () => {
  it('produces sane summary from real fixture', async () => {
    const summary = await summarizeConversation(FIXTURE)
    expect(summary.id).toBe('conversation-small')
    expect(summary.messageCount).toBeGreaterThan(0)
    expect(summary.sizeBytes).toBeGreaterThan(0)
    expect(summary.startedAt).toBeTruthy()
    expect(summary.lastActiveAt).toBeTruthy()
  })
})

describe('streamConversation — malformed line resilience', () => {
  it('skips a corrupted line and continues', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'conv-test-'))
    const path = join(dir, 'malformed.jsonl')
    const goodLine = JSON.stringify({
      type: 'user',
      message: { role: 'user', content: 'before' },
      timestamp: '2026-05-03T00:00:00Z',
    })
    const goodLine2 = JSON.stringify({
      type: 'user',
      message: { role: 'user', content: 'after' },
      timestamp: '2026-05-03T00:00:01Z',
    })
    await writeFile(path, `${goodLine}\n{this is broken json\n${goodLine2}\n`)

    const results: string[] = []
    for await (const m of streamConversation(path)) {
      results.push(m.content)
    }
    expect(results).toEqual(['before', 'after'])
  })
})
