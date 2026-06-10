// Integration test — real Hono app, no mocks.
// Uses Hono's native app.request() (Web Fetch API) rather than supertest's
// Node http.Server adapter, which requires @hono/node-server on Bun.
// supertest is installed as a dev dep for future Node-adapter scenarios (Sprint 4+).
//
// DB: :memory: SQLite placeholder — /health doesn't touch the DB yet.
// Real DB migrations land in Sprint 2.

import { describe, it, expect } from 'vitest'
import { createServer } from '../../src/index.js'

describe('GET /health (integration)', () => {
  const app = createServer()

  it('returns HTTP 200', async () => {
    const res = await app.request('/health')
    expect(res.status).toBe(200)
  })

  it("returns {success: true, data: {status: 'ok', version: <semver>}}", async () => {
    const res = await app.request('/health')
    const body = (await res.json()) as {
      success: boolean
      data: { status: string; version: string }
    }

    expect(body.success).toBe(true)
    expect(body.data.status).toBe('ok')
    expect(body.data.version).toMatch(/^\d+\.\d+\.\d+/)
  })

  it('returns Content-Type: application/json', async () => {
    const res = await app.request('/health')
    expect(res.headers.get('content-type')).toMatch(/application\/json/)
  })
})
