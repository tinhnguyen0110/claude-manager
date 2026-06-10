/**
 * Sprint 36 T36-6 — Zod tolerance tests.
 *
 * Critical: unknown roles MUST coerce to 'unknown', not throw.
 */

import { describe, expect, it } from 'bun:test'
import {
  ConversationMessageZ,
  ConversationRoleZ,
  ConversationSummaryZ,
} from '../../src/conversations/types.js'

describe('ConversationRoleZ — schema-drift tolerance', () => {
  it('accepts known roles', () => {
    expect(ConversationRoleZ.parse('user')).toBe('user')
    expect(ConversationRoleZ.parse('assistant')).toBe('assistant')
    expect(ConversationRoleZ.parse('system')).toBe('system')
    expect(ConversationRoleZ.parse('tool')).toBe('tool')
  })

  it('coerces unknown roles to "unknown" — no throw', () => {
    expect(ConversationRoleZ.parse('robot')).toBe('unknown')
    expect(ConversationRoleZ.parse('orchestrator')).toBe('unknown')
    expect(ConversationRoleZ.parse('')).toBe('unknown')
  })
})

describe('ConversationMessageZ', () => {
  it('parses minimal valid message', () => {
    const parsed = ConversationMessageZ.parse({
      role: 'user',
      content: 'hello',
      timestamp: '2026-05-03T00:00:00Z',
    })
    expect(parsed.role).toBe('user')
    expect(parsed.content).toBe('hello')
  })

  it('parses message with optional fields', () => {
    const parsed = ConversationMessageZ.parse({
      role: 'assistant',
      content: 'reply',
      timestamp: '2026-05-03T00:00:00Z',
      model: 'claude-sonnet-4-6',
      tokenInput: 100,
      tokenOutput: 50,
      tools: ['Read', 'Bash'],
    })
    expect(parsed.model).toBe('claude-sonnet-4-6')
    expect(parsed.tokenInput).toBe(100)
    expect(parsed.tools).toEqual(['Read', 'Bash'])
  })

  it('coerces unknown role within full message', () => {
    const parsed = ConversationMessageZ.parse({
      role: 'orchestrator',
      content: '',
      timestamp: '2026-05-03T00:00:00Z',
    })
    expect(parsed.role).toBe('unknown')
  })

  it('rejects negative tokens', () => {
    expect(() =>
      ConversationMessageZ.parse({
        role: 'user',
        content: '',
        timestamp: '',
        tokenInput: -1,
      }),
    ).toThrow()
  })
})

describe('ConversationSummaryZ', () => {
  it('parses valid summary', () => {
    const parsed = ConversationSummaryZ.parse({
      project: '-home-alice-proj',
      id: 'abc-123',
      startedAt: '2026-05-03T00:00:00Z',
      lastActiveAt: '2026-05-03T01:00:00Z',
      messageCount: 5,
      sizeBytes: 1234,
    })
    expect(parsed.project).toBe('-home-alice-proj')
    expect(parsed.messageCount).toBe(5)
  })

  it('rejects negative counts', () => {
    expect(() =>
      ConversationSummaryZ.parse({
        project: 'x',
        id: 'y',
        startedAt: '',
        lastActiveAt: '',
        messageCount: -1,
        sizeBytes: 0,
      }),
    ).toThrow()
  })
})
