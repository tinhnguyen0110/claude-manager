// Unit tests for the auto-422 validation middleware. Mocks Hono via real
// Hono — these are integration-light: spin a tiny app, dispatch fake requests
// through `app.fetch`, assert response bodies + status codes.

import { describe, expect, it } from 'vitest'
import { Hono } from 'hono'
import { z } from 'zod'
import { getValidated, validateRequest } from './validate.js'

function makeApp() {
  const Body = z.object({
    name: z.string().min(1).max(64),
    count: z.number().int().min(0),
  })
  const Query = z.object({
    scope: z.enum(['global', 'project']),
  })
  const app = new Hono()
  app.post('/echo', validateRequest('json', Body), (c) => {
    const body = getValidated<z.infer<typeof Body>>(c, 'json')
    return c.json({ success: true, data: body })
  })
  app.get('/q', validateRequest('query', Query), (c) => {
    const query = getValidated<z.infer<typeof Query>>(c, 'query')
    return c.json({ success: true, data: query })
  })
  return app
}

describe('validateRequest middleware', () => {
  it('passes a valid JSON body through and exposes it via getValidated', async () => {
    const app = makeApp()
    const res = await app.request('/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'sess', count: 3 }),
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { success: true; data: { name: string; count: number } }
    expect(body.success).toBe(true)
    expect(body.data).toEqual({ name: 'sess', count: 3 })
  })

  it('returns 422 with structured fieldErrors on schema failure', async () => {
    const app = makeApp()
    const res = await app.request('/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: '', count: -1 }),
    })
    expect(res.status).toBe(422)
    const body = (await res.json()) as {
      success: false
      error: { code: string; message: string; fieldErrors: { path: string[]; message: string }[] }
    }
    expect(body.success).toBe(false)
    expect(body.error.code).toBe('validation_failed')
    expect(body.error.fieldErrors.length).toBeGreaterThanOrEqual(2)
    const paths = body.error.fieldErrors.map((e) => e.path.join('.'))
    expect(paths).toContain('name')
    expect(paths).toContain('count')
  })

  it('returns 400 when body is malformed JSON (cannot parse)', async () => {
    const app = makeApp()
    const res = await app.request('/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json',
    })
    expect(res.status).toBe(400)
    const body = (await res.json()) as { success: false; error: { code: string } }
    expect(body.error.code).toBe('bad_request')
  })

  it('treats empty body as {} when content-type is not json', async () => {
    // Body is all-required in `makeApp`, so an empty body should now hit 422
    // (validation failed) rather than 400 (parse failed) — proving the empty
    // body became `{}` and the schema rejected it cleanly.
    const app = makeApp()
    const res = await app.request('/echo', {
      method: 'POST',
      body: '',
    })
    expect(res.status).toBe(422)
  })

  it('validates query params and rejects unknown enum values', async () => {
    const app = makeApp()
    const ok = await app.request('/q?scope=global')
    expect(ok.status).toBe(200)
    const bad = await app.request('/q?scope=loose')
    expect(bad.status).toBe(422)
  })

  it('getValidated throws if middleware was not applied (programmer error)', () => {
    // Construct a bare context-like object without `validated` set.
    expect(() =>
      getValidated(
        { get: () => undefined } as unknown as Parameters<typeof getValidated>[0],
        'json',
      ),
    ).toThrow(/validateRequest/)
  })
})
