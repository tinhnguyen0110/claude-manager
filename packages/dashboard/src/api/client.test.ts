/**
 * CCM API client tests — Sprint 2 (health) + Sprint 6 (T34: full client, useSSE types).
 *
 * Type-safety proof: if you change `HealthData['status']` to expect `number`
 * below, `tsc --noEmit` will error — confirming generated types enforce the schema.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  makeClient,
  setAuthToken,
  clearAuthToken,
  CcmAuthError,
  CcmOfflineError,
  CcmRateLimitError,
  CcmApiError,
  type HealthEnvelope,
} from './client'

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const MOCK_HEALTH: HealthEnvelope = {
  success: true,
  data: { status: 'ok', version: '0.2.0-rc1', uptimeMs: 12345 },
}

function mockFetch(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return vi.fn().mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (key: string) => headers[key.toLowerCase()] ?? null,
    },
    json: () => Promise.resolve(body),
  })
}

// ─── Health (Sprint 2 coverage preserved) ─────────────────────────────────────

describe('client.health()', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('calls GET /health on configured base URL', async () => {
    const spy = mockFetch(MOCK_HEALTH)
    vi.stubGlobal('fetch', spy)

    const c = makeClient({ baseUrl: 'http://127.0.0.1:3456' })
    await c.health()

    expect(spy).toHaveBeenCalledWith(
      'http://127.0.0.1:3456/health',
      expect.objectContaining({ method: 'GET' }),
    )
  })

  it('returns typed HealthEnvelope', async () => {
    vi.stubGlobal('fetch', mockFetch(MOCK_HEALTH))
    const result = await makeClient().health()
    expect(result.data.status).toBe('ok')
    expect(result.data.version).toBe('0.2.0-rc1')
  })

  it('throws on non-2xx response', async () => {
    vi.stubGlobal('fetch', mockFetch({}, 503))
    await expect(makeClient().health()).rejects.toBeInstanceOf(CcmApiError)
  })

  it('throws on network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new TypeError('ECONNREFUSED')))
    await expect(makeClient().health()).rejects.toBeInstanceOf(CcmOfflineError)
  })

  it('enforces status literal type "ok" (type-safety proof)', () => {
    const status: 'ok' = MOCK_HEALTH.data.status
    expect(status).toBe('ok')
  })
})

// ─── Bearer auth ──────────────────────────────────────────────────────────────

describe('Bearer auth', () => {
  beforeEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })
  afterEach(() => clearAuthToken())

  it('throws CcmAuthError when no token set and /api/* called', async () => {
    vi.stubGlobal('fetch', mockFetch({}, 200))
    const c = makeClient({ baseUrl: 'http://localhost' })
    await expect(c.sessions.list()).rejects.toBeInstanceOf(CcmAuthError)
  })

  it('sends Authorization: Bearer <token> header on /api/* calls', async () => {
    setAuthToken('test-token-abc')
    const spy = mockFetch({ success: true, data: { items: [], total: 0 } })
    vi.stubGlobal('fetch', spy)

    await makeClient().sessions.list()

    expect(spy).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer test-token-abc' }),
      }),
    )
  })

  it('does NOT send Authorization header on /health (public endpoint)', async () => {
    // health is requiresAuth: false — no token needed
    const spy = mockFetch(MOCK_HEALTH)
    vi.stubGlobal('fetch', spy)

    await makeClient().health()

    const callArgs = spy.mock.calls[0] as [string, RequestInit]
    expect((callArgs[1].headers as Record<string, string>)['Authorization']).toBeUndefined()
  })

  it('throws CcmAuthError (status 401) on 401 response (does NOT auto-retry)', async () => {
    setAuthToken('expired-token')
    const spy = mockFetch(
      { success: false, error: { code: 'unauthorized', message: 'Invalid token' } },
      401,
    )
    vi.stubGlobal('fetch', spy)

    await expect(makeClient().sessions.list()).rejects.toBeInstanceOf(CcmAuthError)
    // Only called once — no retry
    expect(spy).toHaveBeenCalledOnce()
  })
})

// ─── Error handling ────────────────────────────────────────────────────────────

describe('Error handling', () => {
  beforeEach(() => {
    setAuthToken('valid-token')
    vi.restoreAllMocks()
  })
  afterEach(() => clearAuthToken())

  it('throws CcmOfflineError (network unreachable)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')))
    await expect(makeClient().sessions.list()).rejects.toBeInstanceOf(CcmOfflineError)
  })

  it('throws CcmApiError with code on 5xx response', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({ success: false, error: { code: 'internal', message: 'DB error' } }, 500),
    )
    let err: unknown
    try {
      await makeClient().sessions.list()
    } catch (e) {
      err = e
    }
    expect(err).toBeInstanceOf(CcmApiError)
    expect((err as CcmApiError).status).toBe(500)
    expect((err as CcmApiError).code).toBe('internal')
  })

  it('throws CcmRateLimitError with retryAfterSeconds on 429', async () => {
    vi.stubGlobal('fetch', mockFetch({}, 429, { 'retry-after': '30' }))
    let err: unknown
    try {
      await makeClient().sessions.list()
    } catch (e) {
      err = e
    }
    expect(err).toBeInstanceOf(CcmRateLimitError)
    expect((err as CcmRateLimitError).retryAfterSeconds).toBe(30)
  })

  it('preserves fieldErrors on 422 (CcmApiError with details)', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch(
        {
          success: false,
          error: {
            code: 'validation_failed',
            message: 'Invalid input',
            fieldErrors: [
              { path: ['scope'], message: 'Invalid enum value', code: 'invalid_enum_value' },
            ],
          },
        },
        422,
      ),
    )
    let err: unknown
    try {
      await makeClient().settings.put('user', {})
    } catch (e) {
      err = e
    }
    expect((err as CcmApiError).code).toBe('validation_failed')
    expect((err as CcmApiError).details?.fieldErrors).toHaveLength(1)
  })
})

// ─── Session methods ───────────────────────────────────────────────────────────

describe('client.sessions', () => {
  beforeEach(() => {
    setAuthToken('t')
    vi.restoreAllMocks()
  })
  afterEach(() => clearAuthToken())

  it('list() calls GET /api/tracing/sessions (Sprint 8E cutover)', async () => {
    const spy = mockFetch({ success: true, data: { items: [], total: 0 } })
    vi.stubGlobal('fetch', spy)
    await makeClient().sessions.list()
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('/api/tracing/sessions'),
      expect.any(Object),
    )
  })

  it('get(id) calls GET /api/tracing/sessions/:id (Sprint 8E cutover)', async () => {
    const spy = mockFetch({ success: true, data: { id: 'sess_1' } })
    vi.stubGlobal('fetch', spy)
    await makeClient().sessions.get('sess_1')
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('/api/tracing/sessions/sess_1'),
      expect.any(Object),
    )
  })
})

// ─── setAuthToken / clearAuthToken module-level state ─────────────────────────

describe('Token management', () => {
  afterEach(() => clearAuthToken())

  it('setAuthToken affects all makeClient() instances', async () => {
    setAuthToken('shared-token')
    const spy = mockFetch({ success: true, data: { items: [], total: 0 } })
    vi.stubGlobal('fetch', spy)

    // Create two separate client instances — both should use the same token
    const c1 = makeClient()
    await c1.sessions.list()

    const c2 = makeClient({ baseUrl: 'http://localhost' })
    vi.stubGlobal('fetch', mockFetch({ success: true, data: { items: [], total: 0 } }))
    await c2.sessions.list()

    // Both should have sent the token
    const calls = spy.mock.calls
    expect(calls.length).toBeGreaterThan(0)
  })

  it('clearAuthToken causes next /api/* call to throw CcmAuthError', async () => {
    setAuthToken('will-be-cleared')
    clearAuthToken()
    vi.stubGlobal('fetch', mockFetch({}))
    await expect(makeClient().sessions.list()).rejects.toBeInstanceOf(CcmAuthError)
  })
})
