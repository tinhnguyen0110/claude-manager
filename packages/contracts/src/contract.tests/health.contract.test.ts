/**
 * Contract tests — GET /health
 *
 * Public endpoint (security: []) — no auth required.
 * Response shape: {success: true, data: {status: "ok", version: string, uptimeMs?: number}}
 *
 * Schema-level (Zod) tests are in ../contract.test.ts and still run.
 * This file covers the HTTP contract against the live Prism mock.
 */

import { describe, it, beforeAll, afterAll, expect } from 'vitest'
import {
  bootMockServer,
  teardownMockServer,
  mockFetch,
  expectSuccessEnvelope,
  MOCK_BASE_URL,
} from './_helpers.js'

beforeAll(bootMockServer)
afterAll(teardownMockServer)

describe('GET /health (HTTP contract)', () => {
  it('returns HTTP 200', async () => {
    const res = await mockFetch('/health')
    expect(res.status).toBe(200)
  })

  it('Content-Type is application/json', async () => {
    const res = await mockFetch('/health')
    expect(res.headers.get('content-type')).toMatch(/application\/json/)
  })

  it('response is a success envelope with data.status = "ok"', async () => {
    const res = await mockFetch('/health')
    const body = await expectSuccessEnvelope(res, 200)
    const data = body.data as { status: string; version: string; uptimeMs?: number }
    expect(data.status).toBe('ok')
    expect(typeof data.version).toBe('string')
    expect(data.version.length).toBeGreaterThan(0)
  })

  it('no Authorization header required (public endpoint)', async () => {
    // Fetch without any auth header — should still return 200
    const res = await fetch(`${MOCK_BASE_URL}/health`)
    expect(res.status).toBe(200)
  })

  it.todo('response time < 200ms (liveness probe must be fast)')
})
