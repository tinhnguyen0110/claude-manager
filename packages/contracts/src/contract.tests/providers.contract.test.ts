/**
 * Contract tests — Provider profile CRUD + activate (5 endpoints)
 *
 * Covered:
 *   GET  /api/providers              — list all profiles
 *   POST /api/providers              — create profile (→ 201)
 *   POST /api/providers/:id/activate — activate + write settings (→ 200)
 *
 * PUT /api/providers/:id and DELETE /api/providers/:id require a valid id
 * from a prior POST; these are .todo() until Sprint 4 (real BE).
 *
 * Sprint 50D: authValue is now returned plain (single-user dev tool, encryption
 *   was theatre — see DECISIONS.md). Responses include `authValue` directly.
 *
 * Gate 1 status codes: 200, 201, 401, 403, 404, 422.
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
  providerPayload,
} from './_helpers.js'

// Provider created in beforeAll; used by the activate test.
// Against Prism: POST returns mock data; any ID works for activate.
// Against real server: ID must exist in DB before activate can succeed.
let testProviderId = 'test-provider-id' // Prism fallback; overridden after POST

beforeAll(async () => {
  await bootMockServer()
  // Create a provider so /api/providers/:id/activate works on the real server.
  try {
    const res = await mockPost('/api/providers', providerPayload())
    if (res.status === 201) {
      const body = (await res.json()) as { data?: { id?: string } }
      if (body.data?.id) testProviderId = body.data.id
    }
  } catch {
    // If creation fails (e.g. Prism stub), fall back to hardcoded ID
  }
})
afterAll(teardownMockServer)

// ─── GET /api/providers ──────────────────────────────────────────────────────

describe('GET /api/providers', () => {
  it('returns 200 + success envelope with array of ProviderProfile objects', async () => {
    const res = await mockFetch('/api/providers')
    const body = await expectSuccessEnvelope(res, 200)
    expect(Array.isArray(body.data)).toBe(true)
    const profiles = body.data as Array<{
      id: string
      name: string
      providerType: string
      authType: string
      modelMappings: { sonnet: string; opus: string; haiku: string }
      isActive: boolean
      scope: string
      createdAt: number
    }>
    for (const p of profiles) {
      expect(typeof p.id).toBe('string')
      expect(typeof p.name).toBe('string')
      expect(['anthropic', 'bedrock', 'vertex', 'foundry', 'custom']).toContain(p.providerType)
      expect(['api_key', 'bearer', 'aws', 'gcp', 'none']).toContain(p.authType)
      expect(typeof p.modelMappings.sonnet).toBe('string')
      expect(typeof p.modelMappings.opus).toBe('string')
      expect(typeof p.modelMappings.haiku).toBe('string')
      expect(typeof p.isActive).toBe('boolean')
      expect(['global', 'project']).toContain(p.scope)
      expect(typeof p.createdAt).toBe('number')
    }
  })

  it('response includes plain authValue field (Sprint 50D — encryption removed)', async () => {
    const res = await mockFetch('/api/providers')
    const body = await expectSuccessEnvelope(res, 200)
    const profiles = body.data as Array<Record<string, unknown>>
    for (const p of profiles) {
      // Field always present per schema; defaults to '' for new/legacy rows.
      expect(p).toHaveProperty('authValue')
      expect(typeof p['authValue']).toBe('string')
    }
  })

  it.todo('requires auth — unauthenticated returns 401 error envelope')
  it.todo('supports ?scope= filter (global/project)')
})

// ─── POST /api/providers ─────────────────────────────────────────────────────

describe('POST /api/providers', () => {
  it('creates provider with valid payload → 201 success envelope', async () => {
    const res = await mockPost('/api/providers', providerPayload())
    const body = await expectSuccessEnvelope(res, 201)
    const data = body.data as {
      id: string
      name: string
      providerType: string
      authType: string
      modelMappings: unknown
      isActive: boolean
      scope: string
      createdAt: number
    }
    expect(typeof data.id).toBe('string')
    expect(typeof data.name).toBe('string')
    expect(typeof data.isActive).toBe('boolean')
    expect(typeof data.createdAt).toBe('number')
  })

  it('returned provider includes plain authValue (Sprint 50D — encryption removed)', async () => {
    const res = await mockPost('/api/providers', providerPayload())
    const body = await expectSuccessEnvelope(res, 201)
    expect(body.data).toHaveProperty('authValue')
    expect(typeof (body.data as Record<string, unknown>)['authValue']).toBe('string')
  })

  it('rejects missing name → 422 error envelope', async () => {
    const { name: _n, ...withoutName } = providerPayload() as Record<string, unknown>
    const res = await mockPost('/api/providers', withoutName)
    await expectErrorEnvelope(res, 422)
  })

  it('rejects missing modelMappings → 422 error envelope', async () => {
    const { modelMappings: _m, ...withoutMappings } = providerPayload() as Record<string, unknown>
    const res = await mockPost('/api/providers', withoutMappings)
    await expectErrorEnvelope(res, 422)
  })

  it.todo('rejects invalid providerType (not in enum) → 422 error envelope')
  it.todo('requires auth — unauthenticated returns 401 error envelope')
})

// ─── POST /api/providers/:id/activate ────────────────────────────────────────

describe('POST /api/providers/:id/activate', () => {
  it('activates provider → 200 success envelope with {profile, settings} data', async () => {
    const res = await mockPost(`/api/providers/${testProviderId}/activate`, undefined)
    const body = await expectSuccessEnvelope(res, 200)
    const data = body.data as {
      profile: { id: string; isActive: boolean } | null
      settings: { scope: string; known: unknown; unknownFields: unknown } | null
    }
    // profile must be present
    expect(data.profile).toBeDefined()
    // settings may be null in Sprint 4 (full env merge lands in Sprint 16)
    // Real server returns settings: null with warning; Prism returns mock settings.
    if (data.settings !== null) {
      expect(['user', 'project', 'local']).toContain(data.settings?.scope)
    }
  })

  it.todo('returns 404 for unknown provider id')
  it.todo('returns 403 if another profile is already active (cannot activate two)')
  it.todo('requires auth — unauthenticated returns 401 error envelope')
})

// ─── PUT/DELETE (Sprint 4 — real BE required) ─────────────────────────────────

describe('PUT /api/providers/:id', () => {
  it.todo('updates provider fields → 200 success envelope')
  it.todo('returned provider includes updated authValue after PUT')
  it.todo('returns 404 for unknown id')
})

describe('DELETE /api/providers/:id', () => {
  it.todo('deletes provider → 204 (no body)')
  it.todo('returns 403 if trying to delete the active provider')
  it.todo('returns 404 for unknown id')
})
