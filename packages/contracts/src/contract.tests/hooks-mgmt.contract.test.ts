/**
 * Contract tests — Hook definition management CRUD
 *
 * Covered in this file:
 *   GET  /api/hooks       — list definitions + instances
 *   POST /api/hooks       — create custom hook definition (→ 201)
 *
 * PUT /api/hooks/:id and DELETE /api/hooks/:id require a valid id
 * from a prior POST; tested as .todo() until Sprint 4 (real BE).
 *
 * Gate 1 status codes: 200, 201, 401, 422.
 * Auth: required.
 */

import { describe, it, beforeAll, afterAll, expect } from 'vitest'
import {
  bootMockServer,
  teardownMockServer,
  mockFetch,
  mockPost,
  expectSuccessEnvelope,
  expectErrorEnvelope,
  hookDefPayload,
} from './_helpers.js'

beforeAll(bootMockServer)
afterAll(teardownMockServer)

// ─── GET /api/hooks ──────────────────────────────────────────────────────────

describe('GET /api/hooks', () => {
  it('returns 200 + success envelope with {definitions, instances} data shape', async () => {
    const res = await mockFetch('/api/hooks')
    const body = await expectSuccessEnvelope(res, 200)
    const data = body.data as { definitions: unknown[]; instances: unknown[] }
    expect(Array.isArray(data.definitions)).toBe(true)
    expect(Array.isArray(data.instances)).toBe(true)
  })

  it('each definition includes required fields: id, name, triggerEvent, executionType, actionType, isBuiltin, createdAt', async () => {
    const res = await mockFetch('/api/hooks')
    const body = await expectSuccessEnvelope(res, 200)
    const { definitions } = body.data as {
      definitions: Array<{
        id: string
        name: string
        triggerEvent: string
        executionType: string
        actionType: string
        isBuiltin: boolean
        createdAt: number
      }>
      instances: unknown[]
    }
    for (const def of definitions) {
      expect(typeof def.id).toBe('string')
      expect(typeof def.name).toBe('string')
      expect(typeof def.triggerEvent).toBe('string')
      expect(['proxy', 'script', 'prompt', 'agent']).toContain(def.executionType)
      expect(['observe', 'block', 'inject', 'notify']).toContain(def.actionType)
      expect(typeof def.isBuiltin).toBe('boolean')
      expect(typeof def.createdAt).toBe('number')
    }
  })

  it.todo('supports ?scope= filter')
  it.todo('supports ?builtinOnly=true filter')
  it.todo('requires auth — unauthenticated returns 401 error envelope')
})

// ─── POST /api/hooks ─────────────────────────────────────────────────────────

describe('POST /api/hooks', () => {
  it('creates hook with valid payload → 201 success envelope', async () => {
    const res = await mockPost('/api/hooks', hookDefPayload())
    const body = await expectSuccessEnvelope(res, 201)
    const data = body.data as {
      id: string
      name: string
      triggerEvent: string
      executionType: string
      actionType: string
      isBuiltin: boolean
      createdAt: number
    }
    expect(typeof data.id).toBe('string')
    expect(typeof data.name).toBe('string')
    expect(typeof data.isBuiltin).toBe('boolean')
    expect(typeof data.createdAt).toBe('number')
  })

  it('rejects missing name → 422 error envelope', async () => {
    const { name: _name, ...withoutName } = hookDefPayload() as Record<string, unknown>
    const res = await mockPost('/api/hooks', withoutName)
    await expectErrorEnvelope(res, 422)
  })

  it('rejects missing triggerEvent → 422 error envelope', async () => {
    const { triggerEvent: _te, ...withoutEvent } = hookDefPayload() as Record<string, unknown>
    const res = await mockPost('/api/hooks', withoutEvent)
    await expectErrorEnvelope(res, 422)
  })

  it.todo('rejects invalid executionType value (not in enum) → 422 error envelope')
  it.todo('rejects invalid actionType value (not in enum) → 422 error envelope')
  it.todo('requires auth — unauthenticated returns 401 error envelope')
})

// ─── PUT /api/hooks/:id ──────────────────────────────────────────────────────

describe('PUT /api/hooks/:id', () => {
  it.todo('updates hook definition with kind: "definition" → 200 success envelope')
  it.todo('toggles hook instance with kind: "instance" → 200 success envelope')
  it.todo('returns 404 for unknown id')
  it.todo('returns 403 for built-in hook definitions (cannot update builtins)')
})

// ─── DELETE /api/hooks/:id ───────────────────────────────────────────────────

describe('DELETE /api/hooks/:id', () => {
  it.todo('deletes custom hook definition → 204 (no body)')
  it.todo('returns 403 for built-in hook definitions (cannot delete builtins)')
  it.todo('returns 404 for unknown id')
})
