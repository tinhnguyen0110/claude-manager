/**
 * Sprint 77 T77-BE-7 — Unit tests for ExitPlanMode parser.
 * Uses real input shape verified from live JSONL (2026-04-19 session).
 */

import { describe, it, expect } from 'vitest'
import { extractExitPlanMode, extractExitPlanModeFromLine } from './exit-plan-mode.js'
import type { ParsedLine } from '../jsonl-incremental.js'

const SESSION_ID = 'test-session-77'
const TIMESTAMP = 1713535338803 // 2024-04-19T14:02:18.803Z

// Real-shape ExitPlanMode tool_use item (from live JSONL, stripped to essentials)
const REAL_EXIT_PLAN_MODE_ITEM = {
  type: 'tool_use',
  name: 'ExitPlanMode',
  id: 'toolu_014DYeEHupQXbt3G16TFoKsT',
  input: {
    plan: '# Plan: surface draft vs approved state\n\n## Context\nIntent Mirror captures plans in two phases.',
    planFilePath: '/home/watercry/.claude/plans/read-plan-md-carefully-modular-dolphin.md',
  },
}

describe('extractExitPlanMode — happy paths', () => {
  it('extracts plan from real ExitPlanMode tool_use item', () => {
    const result = extractExitPlanMode(REAL_EXIT_PLAN_MODE_ITEM, SESSION_ID, TIMESTAMP)
    expect(result).not.toBeNull()
    expect(result!.id).toBe('toolu_014DYeEHupQXbt3G16TFoKsT')
    expect(result!.sessionId).toBe(SESSION_ID)
    expect(result!.content).toContain('# Plan: surface draft vs approved state')
    expect(result!.planFilePath).toBe(
      '/home/watercry/.claude/plans/read-plan-md-carefully-modular-dolphin.md',
    )
    expect(result!.source).toBe('ExitPlanMode')
    expect(result!.createdAt).toBe(TIMESTAMP)
  })

  it('handles missing planFilePath (older Claude Code versions) → planFilePath=null', () => {
    const item = {
      ...REAL_EXIT_PLAN_MODE_ITEM,
      input: { plan: '# Plan without file path' },
    }
    const result = extractExitPlanMode(item, SESSION_ID, TIMESTAMP)
    expect(result).not.toBeNull()
    expect(result!.planFilePath).toBeNull()
    expect(result!.content).toBe('# Plan without file path')
  })
})

describe('extractExitPlanMode — skip cases', () => {
  it('returns null for non-ExitPlanMode tool_use (e.g. Bash)', () => {
    const item = { type: 'tool_use', name: 'Bash', id: 'tc_1', input: { command: 'ls' } }
    expect(extractExitPlanMode(item, SESSION_ID, TIMESTAMP)).toBeNull()
  })

  it('returns null for non-tool_use content items', () => {
    const item = { type: 'text', text: '# some text' }
    expect(extractExitPlanMode(item, SESSION_ID, TIMESTAMP)).toBeNull()
  })

  it('returns null when input.plan is empty or missing', () => {
    const noContent = { ...REAL_EXIT_PLAN_MODE_ITEM, input: { plan: '' } }
    expect(extractExitPlanMode(noContent, SESSION_ID, TIMESTAMP)).toBeNull()

    const noPlan = { ...REAL_EXIT_PLAN_MODE_ITEM, input: {} }
    expect(extractExitPlanMode(noPlan, SESSION_ID, TIMESTAMP)).toBeNull()
  })

  it('returns null when input.plan is whitespace only', () => {
    const item = { ...REAL_EXIT_PLAN_MODE_ITEM, input: { plan: '   \n  ' } }
    expect(extractExitPlanMode(item, SESSION_ID, TIMESTAMP)).toBeNull()
  })

  it('returns null when tool_use id is missing', () => {
    const item = { type: 'tool_use', name: 'ExitPlanMode', id: '', input: { plan: '# plan' } }
    expect(extractExitPlanMode(item, SESSION_ID, TIMESTAMP)).toBeNull()
  })

  it('returns null when input is null', () => {
    const item = { type: 'tool_use', name: 'ExitPlanMode', id: 'tc1', input: null }
    expect(extractExitPlanMode(item, SESSION_ID, TIMESTAMP)).toBeNull()
  })
})

describe('extractExitPlanModeFromLine', () => {
  function makeAssistantLine(contentItems: unknown[]): ParsedLine {
    return {
      uuid: 'line-uuid-1',
      type: 'assistant',
      raw: {
        type: 'assistant',
        timestamp: '2026-04-19T14:02:18.803Z',
        message: {
          role: 'assistant',
          content: contentItems,
        },
      },
      byteOffset: 0,
    }
  }

  it('extracts ExitPlanMode plan from assistant line', () => {
    const line = makeAssistantLine([REAL_EXIT_PLAN_MODE_ITEM])
    const results = extractExitPlanModeFromLine(line, SESSION_ID)
    expect(results).toHaveLength(1)
    expect(results[0]!.id).toBe('toolu_014DYeEHupQXbt3G16TFoKsT')
    expect(results[0]!.source).toBe('ExitPlanMode')
  })

  it('returns empty array for lines with no ExitPlanMode items', () => {
    const line = makeAssistantLine([
      { type: 'text', text: 'Just some text' },
      { type: 'tool_use', name: 'Bash', id: 'tc1', input: { command: 'ls' } },
    ])
    expect(extractExitPlanModeFromLine(line, SESSION_ID)).toHaveLength(0)
  })

  it('extracts multiple ExitPlanMode items from one line (edge case)', () => {
    const item2 = {
      ...REAL_EXIT_PLAN_MODE_ITEM,
      id: 'toolu_02xxxxxx',
      input: { plan: '# Second plan' },
    }
    const line = makeAssistantLine([REAL_EXIT_PLAN_MODE_ITEM, item2])
    const results = extractExitPlanModeFromLine(line, SESSION_ID)
    expect(results).toHaveLength(2)
  })

  it('returns empty array when line has no message', () => {
    const line: ParsedLine = { uuid: 'u1', type: 'user', raw: {}, byteOffset: 0 }
    expect(extractExitPlanModeFromLine(line, SESSION_ID)).toHaveLength(0)
  })
})
