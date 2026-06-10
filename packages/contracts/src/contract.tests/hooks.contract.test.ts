/**
 * Contract tests — Hook receiver endpoints (9 hooks × 2 scenarios = 18 tests)
 *
 * Paths per openapi.yaml (T-S2.1):
 *   POST /hooks/session-start   POST /hooks/session-end
 *   POST /hooks/task-created    POST /hooks/task-completed
 *   POST /hooks/pre-tool-use    POST /hooks/post-tool-use
 *   POST /hooks/user-prompt     POST /hooks/post-compact
 *   POST /hooks/permission
 *
 * All hook endpoints are security: [] — no Authorization header needed.
 * Valid payload → 200 HookAck {success: true, data: {received: true, recordedAt: <unix-ms>, eventId?}}
 * Invalid payload (missing required field) → 422 error envelope
 *
 * Prism is booted once via globalSetup (prism-global-setup.ts --seed 42 --dynamic).
 */

import { describe, it, beforeAll, afterAll, expect } from 'vitest'
import {
  bootMockServer,
  teardownMockServer,
  mockPost,
  expectSuccessEnvelope,
  expectErrorEnvelope,
  sessionStartPayload,
  taskHookPayload,
  preToolUsePayload,
  postToolUsePayload,
  hookBasePayload,
  randomId,
  MOCK_BASE_URL,
} from './_helpers.js'

beforeAll(bootMockServer)
afterAll(teardownMockServer)

// ─── 1. POST /hooks/session-start ────────────────────────────────────────────

describe('POST /hooks/session-start', () => {
  it('accepts valid payload → 200 HookAck {success: true, data: {received, recordedAt}}', async () => {
    const res = await mockPost('/hooks/session-start', sessionStartPayload())
    const body = await expectSuccessEnvelope(res, 200)
    const data = body.data as { received: boolean; recordedAt: number; eventId?: number }
    expect(data.received).toBe(true)
    expect(typeof data.recordedAt).toBe('number')
    if (data.eventId !== undefined) {
      expect(typeof data.eventId).toBe('number')
      expect(data.eventId).toBeGreaterThan(0)
    }
  })

  it('rejects missing sessionId → 422 error envelope', async () => {
    const res = await mockPost('/hooks/session-start', { atMs: Date.now() })
    await expectErrorEnvelope(res, 422)
  })

  it('idempotent: same sessionId twice → 200 both times (no duplicate error, ADR-003)', async () => {
    const payload = sessionStartPayload({ sessionId: randomId('idem') })
    const r1 = await mockPost('/hooks/session-start', payload)
    expect(r1.status).toBe(200)
    const r2 = await mockPost('/hooks/session-start', payload)
    expect(r2.status).toBe(200)
    const body = await expectSuccessEnvelope(r2, 200)
    expect((body.data as { received: boolean }).received).toBe(true)
  })

  it('no auth required (security: []) — no Authorization header still returns 200', async () => {
    // Hook endpoints are public per openapi.yaml security: []
    const res = await fetch(`${MOCK_BASE_URL}/hooks/session-start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sessionStartPayload()),
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { success: boolean }
    expect(body.success).toBe(true)
  })
})

// ─── 2. POST /hooks/session-end ──────────────────────────────────────────────

describe('POST /hooks/session-end', () => {
  it('accepts valid payload → 200 HookAck {success: true}', async () => {
    const res = await mockPost(
      '/hooks/session-end',
      hookBasePayload({
        tokenInputTotal: 1000,
        tokenOutputTotal: 500,
        reason: 'user quit',
      }),
    )
    const body = await expectSuccessEnvelope(res, 200)
    expect((body.data as { received: boolean; recordedAt: number }).received).toBe(true)
  })

  it('rejects missing sessionId → 422 error envelope', async () => {
    const res = await mockPost('/hooks/session-end', { tokenInputTotal: 100 })
    await expectErrorEnvelope(res, 422)
  })

  it('idempotent: duplicate session-end → 200 (soft no-op, ADR-003)', async () => {
    const sessId = randomId('end')
    // Start then end twice
    await mockPost('/hooks/session-start', sessionStartPayload({ sessionId: sessId }))
    const r1 = await mockPost('/hooks/session-end', hookBasePayload({ sessionId: sessId }))
    expect(r1.status).toBe(200)
    const r2 = await mockPost('/hooks/session-end', hookBasePayload({ sessionId: sessId }))
    expect(r2.status).toBe(200)
  })
})

// ─── 3. POST /hooks/task-created ─────────────────────────────────────────────

describe('POST /hooks/task-created', () => {
  it('accepts valid TaskHookPayload → 200 HookAck', async () => {
    const res = await mockPost('/hooks/task-created', taskHookPayload('pending'))
    const body = await expectSuccessEnvelope(res, 200)
    expect((body.data as { received: boolean; recordedAt: number }).received).toBe(true)
  })

  it('rejects payload missing task field → 422 error envelope', async () => {
    const res = await mockPost('/hooks/task-created', hookBasePayload())
    await expectErrorEnvelope(res, 422)
  })

  it('idempotent: duplicate task.id → 200 both times (no duplicate error)', async () => {
    const payload = taskHookPayload('pending', {
      task: { id: randomId('task'), title: 'Same Task', status: 'pending' },
    })
    expect((await mockPost('/hooks/task-created', payload)).status).toBe(200)
    expect((await mockPost('/hooks/task-created', payload)).status).toBe(200)
  })
})

// ─── 4. POST /hooks/task-completed ───────────────────────────────────────────

describe('POST /hooks/task-completed', () => {
  it('accepts valid TaskHookPayload with status: "done" → 200 HookAck', async () => {
    const res = await mockPost('/hooks/task-completed', taskHookPayload('done'))
    await expectSuccessEnvelope(res, 200)
  })

  it('rejects payload missing task field → 422 error envelope', async () => {
    const res = await mockPost('/hooks/task-completed', { sessionId: randomId('sess') })
    await expectErrorEnvelope(res, 422)
  })
})

// ─── 5. POST /hooks/pre-tool-use ─────────────────────────────────────────────

describe('POST /hooks/pre-tool-use', () => {
  it('accepts valid PreToolUsePayload → 200 with HookDecision {decision: string}', async () => {
    const res = await mockPost('/hooks/pre-tool-use', preToolUsePayload())
    const body = await expectSuccessEnvelope(res, 200)
    // HookDecision.decision must be one of: allow, block, inject
    const data = body.data as { decision: string }
    expect(['allow', 'block', 'inject']).toContain(data.decision)
  })

  it('rejects payload missing toolName → 422 error envelope', async () => {
    const res = await mockPost('/hooks/pre-tool-use', hookBasePayload())
    await expectErrorEnvelope(res, 422)
  })

  it.todo('no auth required (security: [])')
})

// ─── 6. POST /hooks/post-tool-use ────────────────────────────────────────────

describe('POST /hooks/post-tool-use', () => {
  it('accepts valid PostToolUsePayload → 200 HookAck', async () => {
    const res = await mockPost('/hooks/post-tool-use', postToolUsePayload())
    await expectSuccessEnvelope(res, 200)
  })

  it('rejects payload missing status → 422 error envelope', async () => {
    const res = await mockPost('/hooks/post-tool-use', hookBasePayload({ toolName: 'Bash' }))
    await expectErrorEnvelope(res, 422)
  })

  it.todo('rejects invalid status value (not in ToolCallStatus enum) → 422')
})

// ─── 7. POST /hooks/user-prompt ──────────────────────────────────────────────

describe('POST /hooks/user-prompt', () => {
  it('accepts valid UserPromptPayload → 200 HookAck', async () => {
    const res = await mockPost('/hooks/user-prompt', hookBasePayload({ prompt: 'Hello Claude' }))
    await expectSuccessEnvelope(res, 200)
  })

  it('rejects payload missing prompt field → 422 error envelope', async () => {
    const res = await mockPost('/hooks/user-prompt', hookBasePayload())
    await expectErrorEnvelope(res, 422)
  })

  it.todo('accepts empty prompt string (minLength: 0)')
})

// ─── 8. POST /hooks/post-compact ─────────────────────────────────────────────

describe('POST /hooks/post-compact', () => {
  it('accepts valid PostCompactPayload → 200 HookAck', async () => {
    const res = await mockPost(
      '/hooks/post-compact',
      hookBasePayload({
        tokensBefore: 10000,
        tokensAfter: 3000,
        summary: 'Compacted context to save tokens.',
      }),
    )
    await expectSuccessEnvelope(res, 200)
  })

  it('rejects payload missing sessionId → 422 error envelope', async () => {
    const res = await mockPost('/hooks/post-compact', { tokensBefore: 100 })
    await expectErrorEnvelope(res, 422)
  })

  it.todo('rejects tokensBefore < 0 → 422 error envelope (minimum: 0)')
})

// ─── 9. POST /hooks/permission ───────────────────────────────────────────────

describe('POST /hooks/permission', () => {
  it('accepts valid PermissionHookPayload → 200 HookDecision', async () => {
    const res = await mockPost(
      '/hooks/permission',
      hookBasePayload({
        permission: {
          resource: '/tmp/secret.txt',
          action: 'read',
          detail: 'Claude wants to read secret.txt',
        },
      }),
    )
    const body = await expectSuccessEnvelope(res, 200)
    const data = body.data as { decision: string }
    expect(['allow', 'block', 'inject']).toContain(data.decision)
  })

  it('rejects payload missing permission field → 422 error envelope', async () => {
    const res = await mockPost('/hooks/permission', hookBasePayload())
    await expectErrorEnvelope(res, 422)
  })

  it.todo('rejects missing permission.resource → 422 error envelope')
  it.todo('rejects missing permission.action → 422 error envelope')
  it.todo('fail-safe: if server unreachable, proxy returns allow (documented ADR-003)')
})
