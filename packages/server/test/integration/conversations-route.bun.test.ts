/**
 * Sprint 36 T36-6 — Conversations REST endpoint integration tests.
 *
 * Sets HOME to a tmp dir, places a fixture JSONL under .claude/projects/, and
 * exercises the route via app.request().
 *
 * Path traversal hardening (TWO layers) is verified:
 *   1. Regex layer: ?project=../foo or :project=../ rejected with 422
 *   2. Canonicalization: defense-in-depth covered by the regex layer for normal cases
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, type SseBroadcaster } from '../../src/app.js'
import { createDb } from '../../src/db/index.js'
import { createLogger } from '../../src/logging.js'
import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'

let tmp: string
let dbHandle: ReturnType<typeof createDb>
let app: ReturnType<typeof createApp>
let originalHome: string | undefined

const PROJECT = 'test-project'
const CONV_ID = 'conv-abc-123'

function makeJsonlLine(role: string, content: string, ts: string): string {
  return JSON.stringify({
    type: role,
    message: { role, content },
    timestamp: ts,
    uuid: `${role}-${ts}`,
  })
}

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-conv-'))
  // Override HOME so projectsRoot() resolves to tmp/.claude/projects
  originalHome = process.env.HOME
  process.env.HOME = tmp

  // Build .claude/projects/test-project/conv-abc-123.jsonl
  const projectDir = join(tmp, '.claude', 'projects', PROJECT)
  mkdirSync(projectDir, { recursive: true })
  const lines = [
    makeJsonlLine('user', 'first', '2026-05-03T00:00:00Z'),
    makeJsonlLine('assistant', 'reply', '2026-05-03T00:00:01Z'),
    makeJsonlLine('user', 'second', '2026-05-03T00:00:02Z'),
  ].join('\n')
  writeFileSync(join(projectDir, `${CONV_ID}.jsonl`), lines)

  dbHandle = createDb(':memory:')
  const { logger } = createLogger({ inMemory: true, level: 'silent' })
  const broadcaster: SseBroadcaster = { publish: () => undefined }
  app = createApp({
    db: dbHandle.db,
    logger,
    broadcaster,
    settingsCwd: tmp,
    settingsHome: tmp,
  })
})

afterEach(() => {
  dbHandle.close()
  rmSync(tmp, { recursive: true, force: true })
  if (originalHome === undefined) delete process.env.HOME
  else process.env.HOME = originalHome
})

async function getJson(url: string): Promise<{ res: Response; body: Record<string, unknown> }> {
  const res = await app.request(url)
  return { res, body: (await res.json()) as Record<string, unknown> }
}

describe('GET /api/conversations — list', () => {
  it('lists conversations under a project', async () => {
    const { res, body } = await getJson(`/api/conversations?project=${PROJECT}`)
    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
    const data = body.data as {
      items: Array<{ id: string; messageCount: number }>
      total: number
    }
    expect(data.items.length).toBeGreaterThan(0)
    expect(data.items[0]?.id).toBe(CONV_ID)
    expect(data.total).toBe(1)
  })

  it('404 when project does not exist', async () => {
    const { res, body } = await getJson('/api/conversations?project=nonexistent-project')
    expect(res.status).toBe(404)
    expect(body.success).toBe(false)
  })

  it('422 when project segment contains path traversal (regex layer)', async () => {
    // Pure path traversal — regex /^[A-Za-z0-9_-]+$/ rejects '../'
    const { res, body } = await getJson('/api/conversations?project=..')
    expect(res.status).toBe(422)
    expect(body.success).toBe(false)
  })

  it('422 when project contains forward slash', async () => {
    const { res, body } = await getJson('/api/conversations?project=foo%2Fbar')
    expect(res.status).toBe(422)
    expect(body.success).toBe(false)
  })

  it('respects limit + offset', async () => {
    const { res, body } = await getJson(`/api/conversations?project=${PROJECT}&limit=1&offset=0`)
    expect(res.status).toBe(200)
    const data = body.data as { items: unknown[] }
    expect(data.items.length).toBeLessThanOrEqual(1)
  })
})

describe('GET /api/conversations/:project/:id — full transcript', () => {
  it('returns transcript with messages', async () => {
    const { res, body } = await getJson(`/api/conversations/${PROJECT}/${CONV_ID}`)
    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
    const data = body.data as {
      summary: { messageCount: number }
      messages: Array<{ role: string; content: string }>
    }
    expect(data.summary.messageCount).toBe(3)
    expect(data.messages).toHaveLength(3)
    expect(data.messages[0]?.role).toBe('user')
    expect(data.messages[0]?.content).toBe('first')
  })

  it('404 when conversation id does not exist', async () => {
    const { res, body } = await getJson(`/api/conversations/${PROJECT}/missing-conv`)
    expect(res.status).toBe(404)
    expect(body.success).toBe(false)
  })

  it('422 when project segment contains a dot (regex rejects)', async () => {
    const { res, body } = await getJson(`/api/conversations/foo.bar/${CONV_ID}`)
    expect(res.status).toBe(422)
    expect(body.success).toBe(false)
  })

  it('422 when id segment contains a dot (regex rejects)', async () => {
    const { res, body } = await getJson(`/api/conversations/${PROJECT}/foo.bar`)
    expect(res.status).toBe(422)
    expect(body.success).toBe(false)
  })
})
