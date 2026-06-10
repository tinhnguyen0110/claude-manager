/** Sprint 35 T35-6 — References REST endpoint integration tests */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, type SseBroadcaster } from '../../src/app.js'
import { createDb, type CcmDb } from '../../src/db/index.js'
import { createLogger } from '../../src/logging.js'
import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'
import { replaceRefsForEntity } from '../../src/references/store.js'

let tmp: string
let dbHandle: ReturnType<typeof createDb>
let db: CcmDb
let app: ReturnType<typeof createApp>

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-refs-'))
  mkdirSync(join(tmp, '.claude'), { recursive: true })
  dbHandle = createDb(':memory:')
  db = dbHandle.db
  const { logger } = createLogger({ inMemory: true, level: 'silent' })
  const broadcaster: SseBroadcaster = { publish: () => undefined }
  app = createApp({ db, logger, broadcaster, settingsCwd: tmp, settingsHome: tmp })
})
afterEach(() => {
  dbHandle.close()
  rmSync(tmp, { recursive: true, force: true })
})

async function getJson(url: string) {
  const res = await app.request(url)
  return { res, body: (await res.json()) as Record<string, unknown> }
}

describe('GET /api/references — to_kind + to_id', () => {
  it('empty result when no refs exist', async () => {
    const { res, body } = await getJson('/api/references?to_kind=skill&to_id=create-team')
    expect(res.status).toBe(200)
    expect(body['success']).toBe(true)
    const data = body['data'] as { items: unknown[]; total: number }
    expect(data.items).toHaveLength(0)
    expect(data.total).toBe(0)
  })

  it('returns refs pointing to entity', async () => {
    replaceRefsForEntity(db, 'agent', 'be', [
      {
        fromKind: 'agent',
        fromId: 'be',
        toKind: 'skill',
        toId: 'create-team',
        linkType: 'uses-skill',
      },
    ])
    const { res, body } = await getJson('/api/references?to_kind=skill&to_id=create-team')
    expect(res.status).toBe(200)
    const data = body['data'] as { items: Array<{ fromId: string }>; total: number }
    expect(data.total).toBe(1)
    expect(data.items[0]!.fromId).toBe('be')
  })

  it('pagination: limit and offset work', async () => {
    replaceRefsForEntity(db, 'agent', 'be', [
      { fromKind: 'agent', fromId: 'be', toKind: 'skill', toId: 'x', linkType: 'uses-skill' },
    ])
    replaceRefsForEntity(db, 'agent', 'fe', [
      { fromKind: 'agent', fromId: 'fe', toKind: 'skill', toId: 'x', linkType: 'uses-skill' },
    ])
    replaceRefsForEntity(db, 'agent', 'tester', [
      { fromKind: 'agent', fromId: 'tester', toKind: 'skill', toId: 'x', linkType: 'uses-skill' },
    ])

    const p1 = await getJson('/api/references?to_kind=skill&to_id=x&limit=2&offset=0')
    const p1data = p1.body['data'] as { items: unknown[]; total: number }
    expect(p1data.items).toHaveLength(2)
    expect(p1data.total).toBe(3)

    const p2 = await getJson('/api/references?to_kind=skill&to_id=x&limit=2&offset=2')
    const p2data = p2.body['data'] as { items: unknown[]; total: number }
    expect(p2data.items).toHaveLength(1)
  })
})

describe('GET /api/references — from_kind + from_id', () => {
  it('returns refs from entity', async () => {
    replaceRefsForEntity(db, 'plugin', 'my-plugin', [
      {
        fromKind: 'plugin',
        fromId: 'my-plugin',
        toKind: 'agent',
        toId: 'agent-a',
        linkType: 'provides-agent',
      },
      {
        fromKind: 'plugin',
        fromId: 'my-plugin',
        toKind: 'skill',
        toId: 'skill-b',
        linkType: 'provides-skill',
      },
    ])
    const { body } = await getJson('/api/references?from_kind=plugin&from_id=my-plugin')
    const data = body['data'] as { items: Array<{ toId: string }>; total: number }
    expect(data.total).toBe(2)
    expect(data.items.map((i) => i.toId)).toContain('agent-a')
    expect(data.items.map((i) => i.toId)).toContain('skill-b')
  })
})

describe('GET /api/references — 422 cases', () => {
  it('missing filter pair → 422', async () => {
    const { res } = await getJson('/api/references?to_kind=skill')
    expect(res.status).toBe(422)
  })

  it('neither pair → 422', async () => {
    const { res } = await getJson('/api/references')
    expect(res.status).toBe(422)
  })

  it('invalid kind value → 422', async () => {
    const { res } = await getJson('/api/references?to_kind=session&to_id=x')
    expect(res.status).toBe(422)
  })

  it('limit > 500 → 422', async () => {
    const { res } = await getJson('/api/references?to_kind=skill&to_id=x&limit=501')
    expect(res.status).toBe(422)
  })
})
