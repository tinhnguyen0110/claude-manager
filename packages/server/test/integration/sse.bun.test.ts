// SSE route integration tests — Sprint 4 / T23.
// Runs under bun-test because the route loads events from `bun:sqlite`.
// We drive the server via `app.request()` and read the streamed body in
// chunks via `response.body.getReader()`.

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { desc } from 'drizzle-orm'
import { createApp } from '../../src/app.js'
import { createDb, events, sessions, toolCalls, type CcmDb } from '../../src/db/index.js'
import { createLogger, type CcmLogger } from '../../src/logging.js'
import { Broadcaster } from '../../src/sse/broadcaster.js'

const AUTH = { Authorization: 'Bearer test-token' }

let dbHandle: ReturnType<typeof createDb>
let db: CcmDb
let logger: CcmLogger
let disposeLogger: () => void
let broadcaster: Broadcaster
let app: ReturnType<typeof createApp>

beforeEach(() => {
  dbHandle = createDb(':memory:')
  db = dbHandle.db
  const made = createLogger({ inMemory: true, level: 'silent' })
  logger = made.logger
  disposeLogger = made.dispose
  broadcaster = new Broadcaster()
  app = createApp({ db, logger, broadcaster })
})

afterEach(() => {
  broadcaster.closeAll()
  disposeLogger()
  dbHandle.close()
})

async function readChunks(res: Response, options: { ms: number }): Promise<string> {
  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  const deadline = Date.now() + options.ms
  let buf = ''
  while (Date.now() < deadline) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) break
    const racePromise = Promise.race([
      reader.read().then((r) => ({ kind: 'chunk' as const, value: r })),
      new Promise<{ kind: 'timeout' }>((resolve) =>
        setTimeout(() => resolve({ kind: 'timeout' }), remaining),
      ),
    ])
    const next = await racePromise
    if (next.kind === 'timeout') break
    if (next.value.done) break
    buf += decoder.decode(next.value.value)
  }
  try {
    await reader.cancel()
  } catch {
    /* already cancelled */
  }
  return buf
}

// ───────────────────────────────────────────────────────────────────────────

describe('GET /sse — public per openapi.yaml security: []', () => {
  // /sse is unauthenticated in v1 (loopback-only single-user app).
  // OpenAPI marks it `security: []` and frontend useSSE assumes public.
  // Auth hardening for SSE is Sprint 11/13 (token via fetch-stream).
  it('without bearer → 200 + text/event-stream (public)', async () => {
    const res = await app.request('/sse')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/event-stream')
    expect(res.headers.get('cache-control')).toBe('no-cache')
    await res.body?.cancel()
  })

  it('with bearer → 200 + text/event-stream (also accepts auth)', async () => {
    const res = await app.request('/sse', { headers: AUTH })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/event-stream')
    expect(res.headers.get('cache-control')).toBe('no-cache')
    await res.body?.cancel()
  })
})

// Sprint 8E: hook receivers deleted — seed events directly via DB.
function seedEventRow(sessionId: string, eventType: string, payload: unknown = {}) {
  db.insert(events).values({ sessionId, eventType, payload, createdAt: Date.now() }).run()
}
function seedSessionRow(sessionId: string) {
  db.insert(sessions)
    .values({
      id: sessionId,
      status: 'active',
      startedAt: Date.now(),
      tokenInputTotal: 0,
      tokenOutputTotal: 0,
      costEstimate: 0,
    })
    .onConflictDoNothing()
    .run()
}
function seedToolCallRow(sessionId: string, toolName: string) {
  db.insert(toolCalls)
    .values({
      id: `tc_${toolName}_${Date.now()}_${Math.random()}`,
      sessionId,
      toolName,
      status: 'success',
      createdAt: Date.now(),
    })
    .run()
  db.insert(events)
    .values({ sessionId, eventType: 'tool_call', payload: { toolName }, createdAt: Date.now() })
    .run()
}

describe('GET /sse — replay', () => {
  it('replays the most-recent N events on connect', async () => {
    // Seed events directly into the DB (Sprint 8E: hooks removed).
    seedSessionRow('sess_replay')
    seedEventRow('sess_replay', 'session_started', { session_id: 'sess_replay' })
    seedToolCallRow('sess_replay', 'Bash')

    const res = await app.request('/sse', { headers: AUTH })
    expect(res.status).toBe(200)
    const buf = await readChunks(res, { ms: 250 })
    // We expect at least the session_started + tool_call events to appear.
    expect(buf).toContain('event: session_started')
    expect(buf).toContain('event: tool_call')
    // Each replayed event has `id: <n>` so reconnects can use Last-Event-ID.
    expect(buf).toMatch(/^id: \d+$/m)
  })

  it('honours ?lastEventId= cursor — only emits events after that id', async () => {
    seedSessionRow('sess_cursor')
    seedEventRow('sess_cursor', 'session_started', { session_id: 'sess_cursor' })
    // Capture the latest event id so we can pass it back as a cursor.
    const latest = db.select({ id: events.id }).from(events).orderBy(desc(events.id)).limit(1).get()
    const cursor = latest?.id ?? 0

    // Now insert more events after the cursor.
    seedToolCallRow('sess_cursor', 'Edit')

    const res = await app.request(`/sse?lastEventId=${cursor}`, { headers: AUTH })
    const buf = await readChunks(res, { ms: 250 })
    // Should contain the post-cursor tool_call event.
    expect(buf).toContain('event: tool_call')
    // Should NOT contain the original session_started event (pre-cursor).
    expect(buf.split('event: session_started')).toHaveLength(1)
  })
})

describe('GET /sse — filters', () => {
  it('?session=<id> only delivers events with matching session', async () => {
    seedSessionRow('sess_a')
    seedSessionRow('sess_b')
    seedEventRow('sess_a', 'session_started', { sessionId: 'sess_a' })
    seedEventRow('sess_b', 'session_started', { sessionId: 'sess_b' })
    const res = await app.request('/sse?session=sess_a', { headers: AUTH })
    const buf = await readChunks(res, { ms: 250 })
    expect(buf).toContain('"sessionId":"sess_a"')
    expect(buf).not.toContain('"sessionId":"sess_b"')
  })

  it('?type=tool_call,session_started restricts replay to those types', async () => {
    seedSessionRow('sess_t')
    seedEventRow('sess_t', 'session_started', { session_id: 'sess_t' })
    seedEventRow('sess_t', 'user_prompt', { prompt: 'hi' })
    const res = await app.request('/sse?type=session_started', { headers: AUTH })
    const buf = await readChunks(res, { ms: 250 })
    expect(buf).toContain('event: session_started')
    expect(buf).not.toContain('event: user_prompt')
  })
})

describe('GET /sse — heartbeat', () => {
  it('sends a heartbeat comment within the configured interval', async () => {
    // Re-create app with a tiny heartbeat. To do so we wire the route
    // module manually with a custom `heartbeatMs`.
    const { mountSseRoutes } = await import('../../src/routes/sse.js')
    const { Hono } = await import('hono')
    const tinyApp = new Hono()
    tinyApp.use('*', async (c, next) => {
      c.set('db', db)
      c.set('logger', logger)
      c.set('broadcaster', broadcaster)
      c.set('bootTimeMs', Date.now())
      c.set('requestId', 'test')
      await next()
    })
    mountSseRoutes(tinyApp, { broadcaster, heartbeatMs: 50 })
    const res = await tinyApp.request('/sse', { headers: AUTH })
    const buf = await readChunks(res, { ms: 200 })
    expect(buf).toContain(': heartbeat')
  })
})

describe('GET /sse — live publish', () => {
  it('subscriber receives an event published while the stream is open', async () => {
    const res = await app.request('/sse?type=custom', { headers: AUTH })
    // Read in the background.
    const bufPromise = readChunks(res, { ms: 300 })
    // Give the handler a moment to subscribe.
    await new Promise((r) => setTimeout(r, 30))
    broadcaster.publish({
      type: 'custom',
      atMs: Date.now(),
      payload: { sentinel: 'live-publish' },
    })
    const buf = await bufPromise
    expect(buf).toContain('"sentinel":"live-publish"')
  })
})
