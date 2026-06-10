/**
 * Sprint 28 T28-4 — Agent hooks tests.
 * Covers: Zod schema, executor stub (all 3 fallback values), template smoke test.
 */

import { describe, expect, it } from 'bun:test'
import { AgentHookZ } from '../../src/agent-hooks/types.js'
import type { AgentHook } from '../../src/agent-hooks/types.js'
import { executeAgentHook } from '../../src/agent-hooks/executor-stub.js'
import { interpolate } from '../../src/agent-hooks/template.js'

// ─── AgentHookZ schema ────────────────────────────────────────────────────────

describe('AgentHookZ validation', () => {
  const valid: AgentHook = {
    id: 'security-review',
    trigger: 'PreToolUse',
    promptTemplate: 'Review this ${tool_name} call for security issues.',
    subagentType: 'security-auditor',
    resultRouting: 'block-if-finding',
    fallback: 'allow',
  }

  it('accepts valid minimal hook', () => {
    expect(AgentHookZ.safeParse(valid).success).toBe(true)
  })

  it('accepts full hook with all optional fields', () => {
    const full = {
      ...valid,
      toolsAllowed: ['Read', 'Grep'],
      concurrencyKey: 'security-group',
      timeoutSec: 30,
    }
    expect(AgentHookZ.safeParse(full).success).toBe(true)
  })

  it('accepts pass-through fallback', () => {
    expect(AgentHookZ.safeParse({ ...valid, fallback: 'pass-through' }).success).toBe(true)
  })

  it('accepts all subagentType values', () => {
    const types = [
      'code-reviewer',
      'security-auditor',
      'test-generator',
      'doc-checker',
      'general-purpose',
    ]
    for (const t of types) {
      expect(AgentHookZ.safeParse({ ...valid, subagentType: t }).success).toBe(true)
    }
  })

  it('accepts all resultRouting values', () => {
    const routings = ['inject-context', 'log-only', 'notify', 'block-if-finding']
    for (const r of routings) {
      expect(AgentHookZ.safeParse({ ...valid, resultRouting: r }).success).toBe(true)
    }
  })

  it('422 on missing id', () => {
    const { id: _, ...noId } = valid
    expect(AgentHookZ.safeParse(noId).success).toBe(false)
  })

  it('422 on missing trigger', () => {
    const { trigger: _, ...noTrig } = valid
    expect(AgentHookZ.safeParse(noTrig).success).toBe(false)
  })

  it('422 on missing promptTemplate', () => {
    const { promptTemplate: _, ...noPt } = valid
    expect(AgentHookZ.safeParse(noPt).success).toBe(false)
  })

  it('422 on missing subagentType', () => {
    const { subagentType: _, ...noSt } = valid
    expect(AgentHookZ.safeParse(noSt).success).toBe(false)
  })

  it('422 on missing resultRouting', () => {
    const { resultRouting: _, ...noRr } = valid
    expect(AgentHookZ.safeParse(noRr).success).toBe(false)
  })

  it('422 on missing fallback', () => {
    const { fallback: _, ...noFb } = valid
    expect(AgentHookZ.safeParse(noFb).success).toBe(false)
  })

  it('422 on invalid subagentType', () => {
    expect(AgentHookZ.safeParse({ ...valid, subagentType: 'unknown-type' }).success).toBe(false)
  })

  it('422 on invalid resultRouting', () => {
    expect(AgentHookZ.safeParse({ ...valid, resultRouting: 'delete-file' }).success).toBe(false)
  })

  it('422 on timeoutSec > 300', () => {
    expect(AgentHookZ.safeParse({ ...valid, timeoutSec: 301 }).success).toBe(false)
  })

  it('422 on empty concurrencyKey', () => {
    expect(AgentHookZ.safeParse({ ...valid, concurrencyKey: '' }).success).toBe(false)
  })

  it('422 on empty string in toolsAllowed', () => {
    expect(AgentHookZ.safeParse({ ...valid, toolsAllowed: ['Read', ''] }).success).toBe(false)
  })
})

// ─── executeAgentHook stub ────────────────────────────────────────────────────

describe('executeAgentHook stub', () => {
  const baseHook: AgentHook = {
    id: 'test-hook',
    trigger: 'PreToolUse',
    promptTemplate: 'Review ${tool_name}',
    subagentType: 'security-auditor',
    resultRouting: 'log-only',
    fallback: 'allow',
  }

  it('fallback=allow → decision:allow', async () => {
    const r = await executeAgentHook({ ...baseHook, fallback: 'allow' }, { payload: {} })
    expect(r.decision).toBe('allow')
    expect(r.fallbackUsed).toBe(true)
    expect(r.reason).toContain('stub')
  })

  it('fallback=block → decision:block', async () => {
    const r = await executeAgentHook({ ...baseHook, fallback: 'block' }, { payload: {} })
    expect(r.decision).toBe('block')
    expect(r.fallbackUsed).toBe(true)
  })

  it('fallback=pass-through → decision:allow (proceed unchanged)', async () => {
    const r = await executeAgentHook({ ...baseHook, fallback: 'pass-through' }, { payload: {} })
    expect(r.decision).toBe('allow')
    expect(r.fallbackUsed).toBe(true)
  })

  it('is async (returns Promise)', async () => {
    const p = executeAgentHook(baseHook, { payload: {} })
    expect(p).toBeInstanceOf(Promise)
    await p
  })
})

// ─── Template re-export smoke test ───────────────────────────────────────────

describe('agent-hooks/template re-export', () => {
  it('interpolate works via agent-hooks re-export', () => {
    expect(
      interpolate('${tool_name} @ ${input.path}', {
        tool_name: 'Read',
        input: { path: '/app/main.ts' },
      }),
    ).toBe('Read @ /app/main.ts')
  })

  it('prototype pollution guard still active via re-export', () => {
    expect(interpolate('${__proto__.x}', {})).toBe('')
  })
})
