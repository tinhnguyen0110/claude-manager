// createApp() unit tests — Sprint 4 / T20.
//
// Runs under vitest's Node pool. We pass a placeholder `db` (none of the
// routes covered here actually touch SQLite) and the in-memory pino logger
// so the test never writes to disk or stdout.
//
// `bun:sqlite` round-trip integration is exercised separately by
// `db/db.bun.test.ts` and (Sprint 4 onward) `test/integration/*.bun.test.ts`.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { createApp, NOOP_BROADCASTER, SERVER_VERSION } from './app.js'
import type { CcmDb } from './db/index.js'
import { createLogger, type CcmLogger } from './logging.js'

// Minimal placeholder — none of the routes under test reach into the DB.
const stubDb = {} as unknown as CcmDb
let logger: CcmLogger
let dispose: () => void

beforeEach(() => {
  const made = createLogger({ inMemory: true, level: 'silent' })
  logger = made.logger
  dispose = made.dispose
})

afterEach(() => {
  dispose()
})

function makeApp(overrides: Partial<Parameters<typeof createApp>[0]> = {}): Hono {
  return createApp({
    db: stubDb,
    logger,
    broadcaster: NOOP_BROADCASTER,
    // Sprint 45: tests register their own routes after createApp; SPA catch-all
    // would shadow them. Disable by default in this test file.
    serveDashboard: false,
    ...overrides,
  })
}

// ───────────────────────────────────────────────────────────────────────────

describe('createApp', () => {
  it('returns a Hono instance with a .fetch handler', () => {
    const app = makeApp()
    expect(typeof app.fetch).toBe('function')
  })
})

describe('GET /health', () => {
  it('returns 200 with the canonical envelope', async () => {
    const app = makeApp({ bootTimeMs: Date.now() - 5_000 })
    const res = await app.request('/health')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: true
      data: { status: 'ok'; version: string; uptimeMs: number }
    }
    expect(body.success).toBe(true)
    expect(body.data.status).toBe('ok')
    expect(body.data.version).toBe(SERVER_VERSION)
    expect(body.data.uptimeMs).toBeGreaterThanOrEqual(5_000)
  })

  it('reports uptime as a non-negative integer', async () => {
    const app = makeApp({ bootTimeMs: Date.now() })
    const res = await app.request('/health')
    const body = (await res.json()) as { data: { uptimeMs: number } }
    expect(Number.isInteger(body.data.uptimeMs)).toBe(true)
    expect(body.data.uptimeMs).toBeGreaterThanOrEqual(0)
  })
})

describe('request-id middleware', () => {
  it('echoes the inbound X-Request-Id back on the response', async () => {
    const app = makeApp()
    const res = await app.request('/health', {
      headers: { 'X-Request-Id': 'corr-abc-123' },
    })
    expect(res.headers.get('x-request-id')).toBe('corr-abc-123')
  })

  it('generates a UUID when no inbound header is present', async () => {
    const app = makeApp()
    const res = await app.request('/health')
    const id = res.headers.get('x-request-id')
    expect(id).toBeTruthy()
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
  })
})

describe('body-limit middleware', () => {
  it('returns 413 with payload_too_large envelope when body exceeds the limit', async () => {
    const app = makeApp({ maxBodyBytes: 64 })
    // Need a route that actually consumes a body; mount one.
    app.post('/echo', async (c) => c.json({ success: true, data: await c.req.json() }))
    const big = JSON.stringify({ payload: 'x'.repeat(200) })
    const res = await app.request('/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: big,
    })
    expect(res.status).toBe(413)
    const body = (await res.json()) as { success: false; error: { code: string } }
    expect(body.success).toBe(false)
    expect(body.error.code).toBe('payload_too_large')
  })

  it('lets a body within the limit through unchanged', async () => {
    const app = makeApp({ maxBodyBytes: 1024 })
    app.post('/echo', async (c) => c.json({ success: true, data: await c.req.json() }))
    const res = await app.request('/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ a: 1 }),
    })
    expect(res.status).toBe(200)
  })
})

describe('error handler', () => {
  it('maps a generic thrown Error to a 500 envelope', async () => {
    const app = makeApp()
    app.get('/boom', () => {
      throw new Error('something exploded')
    })
    const res = await app.request('/boom')
    expect(res.status).toBe(500)
    const body = (await res.json()) as { success: false; error: { code: string; message: string } }
    expect(body.success).toBe(false)
    expect(body.error.code).toBe('internal')
    // Non-prod: actual message included so dev can debug.
    expect(body.error.message.length).toBeGreaterThan(0)
  })

  it('honours an HTTPException(status) thrown by a handler', async () => {
    const app = makeApp()
    app.get('/forbidden', () => {
      throw new HTTPException(403, { message: 'no entry' })
    })
    const res = await app.request('/forbidden')
    expect(res.status).toBe(403)
    const body = (await res.json()) as { success: false; error: { code: string; message: string } }
    expect(body.error.code).toBe('forbidden')
    expect(body.error.message).toBe('no entry')
  })

  it('maps SettingsValidationError to 422 with fieldErrors', async () => {
    // Defer the import so this stays in vitest's Node pool — ./settings/writer
    // imports node:fs/promises only.
    const { SettingsValidationError } = await import('./settings/writer.js')
    const app = makeApp()
    app.get('/invalid', () => {
      throw new SettingsValidationError([
        { path: ['known', 'theme'], message: 'must be string', code: 'invalid_type' },
      ])
    })
    const res = await app.request('/invalid')
    expect(res.status).toBe(422)
    const body = (await res.json()) as {
      success: false
      error: { code: string; fieldErrors: { path: string[]; message: string }[] }
    }
    expect(body.error.code).toBe('validation_failed')
    expect(body.error.fieldErrors).toHaveLength(1)
    expect(body.error.fieldErrors[0]?.path).toEqual(['known', 'theme'])
  })

  it('maps SettingsValidationError with unsafe_key fieldError to 422 + envelope code=unsafe_key', async () => {
    // Programmatic callers (e.g. CLI) can hit the writer directly and
    // surface SettingsValidationError whose individual field errors carry
    // `code: 'unsafe_key'`. The envelope-level code should reflect that
    // rather than the generic `validation_failed`, so dashboard clients
    // can branch on prototype-pollution specifically.
    const { SettingsValidationError } = await import('./settings/writer.js')
    const app = makeApp()
    app.get('/proto-write', () => {
      throw new SettingsValidationError([
        {
          path: ['unknownFields'],
          message: "'__proto__' as a settings key is not allowed",
          code: 'unsafe_key',
        },
      ])
    })
    const res = await app.request('/proto-write')
    expect(res.status).toBe(422)
    const body = (await res.json()) as {
      success: false
      error: { code: string; fieldErrors: { code?: string }[] }
    }
    expect(body.error.code).toBe('unsafe_key')
    // fieldErrors array still surfaces — dashboards can pinpoint the key.
    expect(body.error.fieldErrors[0]?.code).toBe('unsafe_key')
  })

  it('maps SettingsValidationError without unsafe_key → 422 + validation_failed', async () => {
    const { SettingsValidationError } = await import('./settings/writer.js')
    const app = makeApp()
    app.get('/ordinary-validation', () => {
      throw new SettingsValidationError([
        { path: ['known', 'theme'], message: 'must be string', code: 'invalid_type' },
      ])
    })
    const res = await app.request('/ordinary-validation')
    expect(res.status).toBe(422)
    const body = (await res.json()) as { success: false; error: { code: string } }
    expect(body.error.code).toBe('validation_failed')
  })

  it('maps SettingsParseError(unsafe_key) to 422 with code=unsafe_key', async () => {
    const { SettingsParseError } = await import('./settings/reader.js')
    const app = makeApp()
    app.get('/proto', () => {
      throw new SettingsParseError("'__proto__' as a JSON key is not allowed", {
        line: 1,
        column: 1,
        position: 0,
        path: '/tmp/x',
        code: 'unsafe_key',
      })
    })
    const res = await app.request('/proto')
    expect(res.status).toBe(422)
    const body = (await res.json()) as { success: false; error: { code: string } }
    expect(body.error.code).toBe('unsafe_key')
  })
})
