/**
 * Sprint 25 T25-2 — Rule evaluator tests.
 *
 * Uses real Claude Code payload shapes (PreToolUse hook format).
 * Tests: 5 spec rules + 4 edge cases + 1 performance test.
 */

import { describe, expect, it } from 'bun:test'
import { evaluateCondition, evaluateRule, getField, RuleZ } from '../../src/rules/evaluator.js'
import type { Rule } from '../../src/rules/evaluator.js'

// ─── Spec rules (real Claude Code PreToolUse payload shapes) ──────────────────

const blockRmRf: Rule = {
  id: 'block-rm-rf',
  condition: {
    kind: 'and',
    clauses: [
      { kind: 'eq', field: 'tool_name', value: 'Bash' },
      { kind: 'regex', field: 'input.command', pattern: 'rm\\s+-rf' },
    ],
  },
  action: 'block',
  reason: 'rm -rf is dangerous',
}

const warnNetworkRead: Rule = {
  id: 'warn-network-read',
  condition: {
    kind: 'and',
    clauses: [
      { kind: 'eq', field: 'tool_name', value: 'Bash' },
      { kind: 'regex', field: 'input.command', pattern: 'curl|wget|nc ' },
    ],
  },
  action: 'warn',
  reason: 'network access detected',
}

const allowReadOnly: Rule = {
  id: 'allow-read-only',
  condition: { kind: 'in', field: 'tool_name', values: ['Read', 'Glob', 'Grep'] },
  action: 'allow',
  reason: 'read-only tools are always safe',
}

const blockSecretFile: Rule = {
  id: 'block-secret-file',
  condition: {
    kind: 'or',
    clauses: [
      { kind: 'contains', field: 'input.file_path', value: '.env' },
      { kind: 'contains', field: 'input.file_path', value: 'id_rsa' },
    ],
  },
  action: 'block',
  reason: 'access to secret file blocked',
}

const nestedLogic: Rule = {
  id: 'nested-logic',
  condition: {
    kind: 'and',
    clauses: [
      { kind: 'eq', field: 'tool_name', value: 'Bash' },
      {
        kind: 'not',
        clause: {
          kind: 'or',
          clauses: [
            { kind: 'eq', field: 'input.command', value: 'echo hello' },
            { kind: 'eq', field: 'input.command', value: 'ls' },
          ],
        },
      },
    ],
  },
  action: 'warn',
  reason: 'bash command not in allowlist',
}

// ─── Spec rule tests ──────────────────────────────────────────────────────────

describe('evaluateRule — blockRmRf', () => {
  it('matches Bash + rm -rf → action:block', () => {
    const result = evaluateRule(blockRmRf, {
      tool_name: 'Bash',
      input: { command: 'rm -rf /tmp/foo' },
    })
    expect(result.matched).toBe(true)
    expect(result.action).toBe('block')
    expect(result.reason).toBe('rm -rf is dangerous')
  })

  it('non-Bash tool → no match', () => {
    const result = evaluateRule(blockRmRf, { tool_name: 'Read', input: { command: 'rm -rf /' } })
    expect(result.matched).toBe(false)
    expect(result.action).toBe('allow')
  })

  it('Bash + safe command → no match', () => {
    const result = evaluateRule(blockRmRf, {
      tool_name: 'Bash',
      input: { command: 'ls -la /tmp' },
    })
    expect(result.matched).toBe(false)
  })

  it('Bash + rm -rf with extra spaces → still matches (regex is flexible)', () => {
    const result = evaluateRule(blockRmRf, {
      tool_name: 'Bash',
      input: { command: 'rm  -rf /var/log' },
    })
    expect(result.matched).toBe(true)
  })
})

describe('evaluateRule — allowReadOnly', () => {
  it('Read tool → matched (allow)', () => {
    const r = evaluateRule(allowReadOnly, { tool_name: 'Read' })
    expect(r.matched).toBe(true)
    expect(r.action).toBe('allow')
  })

  it('Edit tool → not in allowlist → no match', () => {
    const r = evaluateRule(allowReadOnly, { tool_name: 'Edit' })
    expect(r.matched).toBe(false)
  })
})

describe('evaluateRule — blockSecretFile (or + contains)', () => {
  it('.env path → blocked', () => {
    const r = evaluateRule(blockSecretFile, {
      tool_name: 'Read',
      input: { file_path: '/home/user/.env' },
    })
    expect(r.matched).toBe(true)
    expect(r.action).toBe('block')
  })

  it('id_rsa path → blocked', () => {
    const r = evaluateRule(blockSecretFile, { input: { file_path: '/home/user/.ssh/id_rsa' } })
    expect(r.matched).toBe(true)
  })

  it('normal file → not matched', () => {
    const r = evaluateRule(blockSecretFile, { input: { file_path: '/home/user/project/main.ts' } })
    expect(r.matched).toBe(false)
  })
})

describe('evaluateRule — nestedLogic (AND + NOT + OR)', () => {
  it('Bash + non-allowlisted command → warn', () => {
    const r = evaluateRule(nestedLogic, {
      tool_name: 'Bash',
      input: { command: 'curl example.com' },
    })
    expect(r.matched).toBe(true)
    expect(r.action).toBe('warn')
  })

  it('Bash + allowlisted command (ls) → no match (NOT clause)', () => {
    const r = evaluateRule(nestedLogic, { tool_name: 'Bash', input: { command: 'ls' } })
    expect(r.matched).toBe(false)
  })
})

// ─── Edge cases ───────────────────────────────────────────────────────────────

describe('evaluateCondition — edge cases', () => {
  it('missing field → matcher returns false (no throw)', () => {
    const result = evaluateCondition(
      { kind: 'eq', field: 'input.command', value: 'anything' },
      { tool_name: 'Bash' }, // no 'input' key
    )
    expect(result).toBe(false)
  })

  it('deeply nested dot-path missing → false', () => {
    expect(evaluateCondition({ kind: 'eq', field: 'a.b.c.d', value: 'x' }, {})).toBe(false)
  })

  it('empty AND clauses → false (vacuous truth bad UX)', () => {
    expect(evaluateCondition({ kind: 'and', clauses: [] }, { tool_name: 'Bash' })).toBe(false)
  })

  it('empty OR clauses → false', () => {
    expect(evaluateCondition({ kind: 'or', clauses: [] }, { tool_name: 'Bash' })).toBe(false)
  })

  it('invalid regex pattern → false (graceful)', () => {
    const result = evaluateCondition(
      { kind: 'regex', field: 'input.command', pattern: '[' }, // invalid regex
      { input: { command: 'rm -rf /' } },
    )
    expect(result).toBe(false)
  })

  it('field is object (not string) + eq matcher → false (type mismatch)', () => {
    expect(
      evaluateCondition(
        { kind: 'eq', field: 'input', value: 'something' },
        { input: { command: 'ls' } }, // input is an object, not string
      ),
    ).toBe(false)
  })

  it('ne matcher: field != value → true', () => {
    expect(
      evaluateCondition({ kind: 'ne', field: 'tool_name', value: 'Bash' }, { tool_name: 'Read' }),
    ).toBe(true)
  })

  it('5-level nested AND/OR/NOT evaluates correctly', () => {
    // Deeply nested: NOT(OR(AND(eq,eq), NOT(eq))) where only inner eq matches
    const cond = {
      kind: 'not' as const,
      clause: {
        kind: 'or' as const,
        clauses: [
          {
            kind: 'and' as const,
            clauses: [
              { kind: 'eq' as const, field: 'a', value: 'x' },
              { kind: 'eq' as const, field: 'b', value: 'y' },
            ],
          },
          {
            kind: 'not' as const,
            clause: { kind: 'eq' as const, field: 'c', value: 'z' },
          },
        ],
      },
    }
    // payload: a=x (match), b=NOT_y (no AND match), c=z (inner eq matches → NOT=false → outer OR has one true)
    // OR(AND(true,false), NOT(true)) = OR(false, false) = false → NOT(false) = true
    const result = evaluateCondition(cond, { a: 'x', b: 'nope', c: 'z' })
    expect(result).toBe(true)
  })
})

// ─── Pure function check ──────────────────────────────────────────────────────

describe('evaluateRule — pure function', () => {
  it('same input → same output (no Date.now/random side effects)', () => {
    const payload = { tool_name: 'Bash', input: { command: 'rm -rf /tmp' } }
    const r1 = evaluateRule(blockRmRf, payload)
    const r2 = evaluateRule(blockRmRf, payload)
    expect(r1).toEqual(r2)
  })
})

// ─── Performance ─────────────────────────────────────────────────────────────

describe('evaluateRule — performance', () => {
  it('1000 evaluations <10ms wall time', () => {
    const payload = { tool_name: 'Bash', input: { command: 'rm -rf /tmp/test' } }
    const t0 = performance.now()
    for (let i = 0; i < 1000; i++) {
      evaluateRule(blockRmRf, payload)
    }
    const elapsed = performance.now() - t0
    console.log(`  [T25-2 perf] 1000 evaluations: ${elapsed.toFixed(2)}ms`)
    expect(elapsed).toBeLessThan(10)
  })
})

// ─── Zod schema validation ────────────────────────────────────────────────────

describe('RuleZ schema', () => {
  it('parses valid rule', () => {
    const parsed = RuleZ.safeParse(blockRmRf)
    expect(parsed.success).toBe(true)
  })

  it('rejects rule with unknown action', () => {
    const parsed = RuleZ.safeParse({ ...blockRmRf, action: 'delete' })
    expect(parsed.success).toBe(false)
  })

  it('rejects rule with empty id', () => {
    const parsed = RuleZ.safeParse({ ...blockRmRf, id: '' })
    expect(parsed.success).toBe(false)
  })
})

// ─── getField helper ──────────────────────────────────────────────────────────

describe('getField', () => {
  it('top-level field', () => {
    expect(getField({ tool_name: 'Bash' }, 'tool_name')).toBe('Bash')
  })

  it('nested dot-path', () => {
    expect(getField({ input: { command: 'ls' } }, 'input.command')).toBe('ls')
  })

  it('missing path → undefined', () => {
    expect(getField({}, 'input.command')).toBeUndefined()
  })

  it('null at intermediate path → undefined', () => {
    expect(getField({ input: null }, 'input.command')).toBeUndefined()
  })
})
