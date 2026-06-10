// Zod schema unit tests — Sprint 2 / T11.
// Covers valid + invalid inputs for at least 5 schemas across the resource
// surface; exhaustive contract tests live in `src/contract.tests/` (T15).

import { describe, expect, it } from 'vitest'
import {
  AnalyticsSummary,
  ErrorDetails,
  HealthData,
  HookDecision,
  HookUpdate,
  ProviderProfile,
  ProviderProfileCreate,
  Session,
  SessionListData,
  SettingsKnown,
  SettingsPayload,
  SettingsUpdate,
  Task,
  ToolCall,
  validate,
} from '../index.js'

describe('Session schema', () => {
  it('accepts a complete record', () => {
    const result = Session.safeParse({
      id: 'sess_01HZX',
      projectPath: '/tmp/x',
      status: 'active',
      logLevel: 'standard',
      modelProvider: 'Anthropic Direct',
      startedAt: 1_700_000_000_000,
      endedAt: null,
      tokenInputTotal: 1000,
      tokenOutputTotal: 500,
      costEstimate: 0.0123,
    })
    expect(result.success).toBe(true)
  })

  it('rejects an invalid status enum', () => {
    const result = Session.safeParse({
      id: 'sess_01',
      status: 'closed',
      logLevel: 'standard',
      startedAt: 0,
      tokenInputTotal: 0,
      tokenOutputTotal: 0,
    })
    expect(result.success).toBe(false)
  })

  it('rejects negative token totals', () => {
    const result = Session.safeParse({
      id: 'sess_01',
      status: 'active',
      logLevel: 'standard',
      startedAt: 0,
      tokenInputTotal: -1,
      tokenOutputTotal: 0,
    })
    expect(result.success).toBe(false)
  })
})

describe('Task schema', () => {
  it('accepts pending task with no timestamps', () => {
    const result = Task.safeParse({
      id: 't1',
      sessionId: 'sess_01',
      title: 'Implement T11',
      status: 'pending',
      toolCallCount: 0,
    })
    expect(result.success).toBe(true)
  })

  it('rejects empty title', () => {
    const result = Task.safeParse({
      id: 't1',
      sessionId: 'sess_01',
      title: '',
      status: 'pending',
      toolCallCount: 0,
    })
    expect(result.success).toBe(false)
  })
})

describe('ToolCall schema', () => {
  it('accepts success tool call with arbitrary input/output JSON', () => {
    const result = ToolCall.safeParse({
      id: 'tc_1',
      sessionId: 'sess_01',
      toolName: 'Bash',
      input: { command: 'ls' },
      output: { stdout: 'README.md\n' },
      durationMs: 12,
      status: 'success',
      createdAt: 1_700_000_000_000,
    })
    expect(result.success).toBe(true)
  })

  it('rejects unknown status enum', () => {
    const result = ToolCall.safeParse({
      id: 'tc_1',
      sessionId: 'sess_01',
      toolName: 'Bash',
      status: 'pending',
      createdAt: 0,
    })
    expect(result.success).toBe(false)
  })
})

describe('Hook schemas', () => {
  // Sprint 8E: payload schemas (PreToolUsePayload, TaskHookPayload, etc.) removed.
  // Tracing pipeline replaces hook-based ingestion. HookDecision kept for Sprint 25 Rule Engine.

  it('HookDecision constrains the enum', () => {
    expect(HookDecision.safeParse({ decision: 'allow' }).success).toBe(true)
    expect(HookDecision.safeParse({ decision: 'block', reason: 'unsafe' }).success).toBe(true)
    expect(HookDecision.safeParse({ decision: 'maybe' }).success).toBe(false)
  })

  it('HookUpdate discriminator routes to the right shape', () => {
    expect(HookUpdate.safeParse({ kind: 'instance', enabled: false }).success).toBe(true)
    expect(HookUpdate.safeParse({ kind: 'definition', name: 'x' }).success).toBe(true)
    expect(HookUpdate.safeParse({ kind: 'other' }).success).toBe(false)
  })
})

describe('Provider schemas', () => {
  it('ProviderProfileCreate accepts a custom provider with all required fields', () => {
    const result = ProviderProfileCreate.safeParse({
      name: 'MiniMax Production',
      providerType: 'custom',
      baseUrl: 'https://api.minimax.io/anthropic',
      authType: 'bearer',
      authValue: 'sk-test-redacted',
      modelMappings: {
        sonnet: 'MiniMax-M2.7',
        opus: 'MiniMax-M2.7',
        haiku: 'MiniMax-M2.7',
      },
      extraEnv: { API_TIMEOUT_MS: '3000000' },
      scope: 'global',
    })
    expect(result.success).toBe(true)
  })

  it('ProviderProfile carries plain authValue (Sprint 50D — encryption removed)', () => {
    const result = ProviderProfile.safeParse({
      id: 'p1',
      name: 'X',
      providerType: 'anthropic',
      authType: 'api_key',
      authValue: 'sk-ant-plain-1234567890',
      modelMappings: { sonnet: 's', opus: 'o', haiku: 'h' },
      isActive: false,
      scope: 'global',
      createdAt: 1_700_000_000_000,
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.authValue).toBe('sk-ant-plain-1234567890')
    }
  })

  it('ProviderProfile defaults authValue to empty string when omitted', () => {
    const result = ProviderProfile.safeParse({
      id: 'p1',
      name: 'X',
      providerType: 'anthropic',
      authType: 'api_key',
      modelMappings: { sonnet: 's', opus: 'o', haiku: 'h' },
      isActive: false,
      scope: 'global',
      createdAt: 1_700_000_000_000,
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.authValue).toBe('')
    }
  })

  it('rejects modelMappings missing a required role', () => {
    const result = ProviderProfileCreate.safeParse({
      name: 'X',
      providerType: 'custom',
      authType: 'bearer',
      modelMappings: { sonnet: 's', opus: 'o' },
      scope: 'global',
    })
    expect(result.success).toBe(false)
  })
})

describe('Settings schemas (ADR-007 unknown-keys)', () => {
  it('SettingsPayload preserves arbitrary unknown keys', () => {
    const payload = {
      scope: 'user',
      known: { theme: 'dark' },
      unknownFields: {
        skipDangerousModePermissionPrompt: true,
        weirdInternalKey: { nested: ['ok'] },
      },
    }
    const result = SettingsPayload.safeParse(payload)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.unknownFields).toEqual(payload.unknownFields)
    }
  })

  it('SettingsKnown rejects unknown top-level keys (strict)', () => {
    const result = SettingsKnown.safeParse({
      theme: 'dark',
      thisKeyIsUnknown: true,
    })
    // Strict rejects unknown keys — they belong in `unknownFields`, not `known`.
    expect(result.success).toBe(false)
  })

  it('SettingsUpdate accepts a partial known payload + unknownFields together', () => {
    const result = SettingsUpdate.safeParse({
      known: { theme: 'light' },
      unknownFields: { something: 'else' },
    })
    expect(result.success).toBe(true)
  })
})

describe('Envelope + analytics', () => {
  it('HealthData parses', () => {
    expect(HealthData.safeParse({ status: 'ok', version: '0.2.0-rc1' }).success).toBe(true)
    expect(HealthData.safeParse({ status: 'down', version: '0.2.0-rc1' }).success).toBe(false)
  })

  it('ErrorDetails enforces error-code enum', () => {
    expect(ErrorDetails.safeParse({ code: 'not_found', message: 'gone' }).success).toBe(true)
    expect(ErrorDetails.safeParse({ code: 'wat', message: 'gone' }).success).toBe(false)
  })

  it('SessionListData wraps an array + total', () => {
    const result = SessionListData.safeParse({ items: [], total: 0 })
    expect(result.success).toBe(true)
  })

  it('AnalyticsSummary requires totals + tokenSeries + toolDistribution', () => {
    const result = AnalyticsSummary.safeParse({
      totals: {
        sessions: 0,
        tokensInput: 0,
        tokensOutput: 0,
        costEstimate: 0,
        hooksActive: 0,
        // Sprint 51 new KPI fields
        errorsToday: 0,
        tasksCompletedToday: 0,
        hooksFiredToday: 0,
        costPriorPeriod: 0,
      },
      tokenSeries: [],
      toolDistribution: [],
    })
    expect(result.success).toBe(true)
  })
})

describe('validate() helper', () => {
  it('returns structured fieldErrors on failure (mirrors ErrorDetails.fieldErrors)', () => {
    const result = validate(Task, { id: 't1', sessionId: 'sess_01', status: 'pending' })
    expect(result.success).toBe(false)
    if (!result.success) {
      // Missing `title` and `toolCallCount` — both surfaced as field errors.
      const paths = result.fieldErrors.map((e) => e.path.join('.'))
      expect(paths).toContain('title')
      expect(paths).toContain('toolCallCount')
      for (const e of result.fieldErrors) {
        expect(typeof e.message).toBe('string')
        expect(e.message.length).toBeGreaterThan(0)
      }
    }
  })

  it('returns parsed data on success', () => {
    const result = validate(HealthData, { status: 'ok', version: '0.2.0-rc1' })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.status).toBe('ok')
    }
  })
})
