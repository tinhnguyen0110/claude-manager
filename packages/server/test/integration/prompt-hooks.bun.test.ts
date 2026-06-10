/**
 * Sprint 27 T27-4 — Prompt hooks tests.
 * Covers: interpolate, executor stub, Zod schema validation.
 */

import { describe, expect, it } from 'bun:test'
import { interpolate } from '../../src/prompt-hooks/template.js'
import { executePromptHook } from '../../src/prompt-hooks/executor-stub.js'
import { PromptHookZ } from '../../src/prompt-hooks/types.js'
import type { PromptHook } from '../../src/prompt-hooks/types.js'

// ─── interpolate ─────────────────────────────────────────────────────────────

describe('interpolate', () => {
  it('replaces simple top-level reference', () => {
    expect(interpolate('tool: ${tool_name}', { tool_name: 'Bash' })).toBe('tool: Bash')
  })

  it('replaces nested dot-path reference', () => {
    expect(interpolate('cmd: ${input.command}', { input: { command: 'ls -la' } })).toBe(
      'cmd: ls -la',
    )
  })

  it('missing variable → empty string (no throw)', () => {
    expect(interpolate('x: ${missing.field}', {})).toBe('x: ')
  })

  it('deeply nested path', () => {
    const ctx = { a: { b: { c: { d: 'found' } } } }
    expect(interpolate('${a.b.c.d}', ctx)).toBe('found')
  })

  it('multiple references in one template', () => {
    const ctx = { tool_name: 'Edit', input: { path: '/foo.ts' } }
    expect(interpolate('${tool_name} editing ${input.path}', ctx)).toBe('Edit editing /foo.ts')
  })

  it('non-string value coerced to string', () => {
    expect(interpolate('count: ${n}', { n: 42 })).toBe('count: 42')
  })

  it('prototype pollution attempt via __proto__ → empty string (safe)', () => {
    const result = interpolate('${__proto__.polluted}', {})
    expect(result).toBe('')
  })

  it('prototype pollution via constructor → empty string (safe)', () => {
    const result = interpolate('${constructor.name}', {})
    expect(result).toBe('')
  })

  it('prototype pollution via nested __proto__ → empty string', () => {
    const result = interpolate('${a.__proto__.polluted}', { a: {} })
    expect(result).toBe('')
  })

  it('empty placeholder ${} is not matched (no replacement)', () => {
    // ${} has no path — regex [^}]+ requires ≥1 char, so ${}  passes through unchanged
    expect(interpolate('${}', { '': 'val' })).toBe('${}')
  })

  it('template with no placeholders → unchanged', () => {
    expect(interpolate('no placeholders here', { x: 1 })).toBe('no placeholders here')
  })
})

// ─── executePromptHook (stub) ─────────────────────────────────────────────────

describe('executePromptHook stub', () => {
  const baseHook: PromptHook = {
    id: 'test-hook',
    trigger: 'PreToolUse',
    promptTemplate: 'Is ${tool_name} safe?',
    fallback: 'allow',
  }

  it('returns fallback decision (allow)', async () => {
    const result = await executePromptHook(baseHook, { payload: { tool_name: 'Bash' } })
    expect(result.decision).toBe('allow')
    expect(result.fallbackUsed).toBe(true)
    expect(result.reason).toContain('stub')
  })

  it('returns fallback decision (block)', async () => {
    const blockHook = { ...baseHook, fallback: 'block' as const }
    const result = await executePromptHook(blockHook, { payload: {} })
    expect(result.decision).toBe('block')
    expect(result.fallbackUsed).toBe(true)
  })

  it('is async (returns Promise)', async () => {
    const p = executePromptHook(baseHook, { payload: {} })
    expect(p).toBeInstanceOf(Promise)
    await p
  })
})

// ─── PromptHookZ schema ───────────────────────────────────────────────────────

describe('PromptHookZ validation', () => {
  const valid = {
    id: 'my-hook',
    trigger: 'PreToolUse',
    promptTemplate: 'Is this safe: ${tool_name}?',
    fallback: 'allow',
  }

  it('accepts valid minimal hook', () => {
    expect(PromptHookZ.safeParse(valid).success).toBe(true)
  })

  it('accepts full hook with all optional fields', () => {
    const full = {
      ...valid,
      model: 'claude-haiku-4-5',
      maxTokens: 256,
      timeoutMs: 5000,
      cacheKey: ['tool_name', 'input.command'],
    }
    expect(PromptHookZ.safeParse(full).success).toBe(true)
  })

  it('422 on missing id', () => {
    const { id: _, ...noId } = valid
    expect(PromptHookZ.safeParse(noId).success).toBe(false)
  })

  it('422 on missing trigger', () => {
    const { trigger: _, ...noTrig } = valid
    expect(PromptHookZ.safeParse(noTrig).success).toBe(false)
  })

  it('422 on missing promptTemplate', () => {
    const { promptTemplate: _, ...noPt } = valid
    expect(PromptHookZ.safeParse(noPt).success).toBe(false)
  })

  it('422 on missing fallback', () => {
    const { fallback: _, ...noFb } = valid
    expect(PromptHookZ.safeParse(noFb).success).toBe(false)
  })

  it('422 on invalid trigger value', () => {
    expect(PromptHookZ.safeParse({ ...valid, trigger: 'PostToolUse' }).success).toBe(false)
  })

  it('422 on maxTokens > 4000', () => {
    expect(PromptHookZ.safeParse({ ...valid, maxTokens: 5000 }).success).toBe(false)
  })

  it('422 on timeoutMs > 30000', () => {
    expect(PromptHookZ.safeParse({ ...valid, timeoutMs: 99999 }).success).toBe(false)
  })

  it('422 on empty promptTemplate', () => {
    expect(PromptHookZ.safeParse({ ...valid, promptTemplate: '' }).success).toBe(false)
  })
})
