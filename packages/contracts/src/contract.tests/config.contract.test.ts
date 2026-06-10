/**
 * Contract tests — CCM server config endpoints
 *
 * Covered:
 *   GET /api/config   — read server config
 *   PUT /api/config   — update server config (→ 200)
 *
 * Response shape: ServerConfig {port, host, logLevel, dataRetentionDays, dbPath, version, ...}
 *
 * Gate 1 status codes: 200, 401, 422.
 * Auth: required.
 */

import { describe, it, beforeAll, afterAll, expect } from 'vitest'
import {
  bootMockServer,
  teardownMockServer,
  mockFetch,
  mockPut,
  expectSuccessEnvelope,
  expectErrorEnvelope,
} from './_helpers.js'

beforeAll(bootMockServer)
afterAll(teardownMockServer)

// ─── GET /api/config ─────────────────────────────────────────────────────────

describe('GET /api/config', () => {
  it('returns 200 + success envelope with ServerConfig data shape', async () => {
    const res = await mockFetch('/api/config')
    const body = await expectSuccessEnvelope(res, 200)
    const data = body.data as {
      port: number
      host: string
      logLevel: string
      dataRetentionDays: number
      dbPath: string
      version: string
    }
    // All required ServerConfig fields
    expect(typeof data.port).toBe('number')
    expect(data.port).toBeGreaterThanOrEqual(1)
    expect(data.port).toBeLessThanOrEqual(65535)
    expect(typeof data.host).toBe('string')
    expect(['minimal', 'standard', 'full']).toContain(data.logLevel)
    expect(typeof data.dataRetentionDays).toBe('number')
    expect(data.dataRetentionDays).toBeGreaterThanOrEqual(0)
    expect(typeof data.dbPath).toBe('string')
    expect(typeof data.version).toBe('string')
  })

  it.todo('requires auth — unauthenticated returns 401 error envelope')
})

// ─── PUT /api/config ─────────────────────────────────────────────────────────

describe('PUT /api/config', () => {
  it('accepts valid ServerConfigUpdate → 200 success envelope', async () => {
    const res = await mockPut('/api/config', {
      logLevel: 'standard',
      dataRetentionDays: 90,
    })
    const body = await expectSuccessEnvelope(res, 200)
    const data = body.data as { logLevel: string; port: number }
    expect(['minimal', 'standard', 'full']).toContain(data.logLevel)
    expect(typeof data.port).toBe('number')
  })

  it('rejects invalid logLevel (not in enum) → 422 error envelope', async () => {
    const res = await mockPut('/api/config', { logLevel: 'VERBOSE' })
    await expectErrorEnvelope(res, 422)
  })

  it.todo('rejects port out of range (< 1 or > 65535) → 422 error envelope')
  it.todo('requires auth — unauthenticated returns 401 error envelope')
})
