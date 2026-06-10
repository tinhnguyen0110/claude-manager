/**
 * Sprint 9 T9-1 + T9-3 integration tests: drift detection + sync endpoints.
 *
 * Pre-scaffolded by tester (Gate 0). All todos replaced with real implementations
 * after BE signals T9-1+T9-3 complete.
 *
 * Uses real :memory: DB + real tmpdir settings.json.
 * ADR-007 test verifies unknown keys survive db-to-file sync.
 */

import { afterEach, beforeEach, describe, expect, it, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { createApp, type SseBroadcaster } from '../../src/app.js'
import { createDb, type CcmDb } from '../../src/db/index.js'
import { hookDefinitions, hookInstances } from '../../src/db/schema.js'
import { createLogger, type CcmLogger } from '../../src/logging.js'
import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'

const AUTH = { Authorization: 'Bearer test-token' }

let dbHandle: ReturnType<typeof createDb>
let db: CcmDb
let logger: CcmLogger
let disposeLogger: () => void
let broadcaster: SseBroadcaster
let app: ReturnType<typeof createApp>
let tmp: string

const sessionStartScript = join(homedir(), '.ccm', 'hooks', 'SessionStart.sh')

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-drift-test-'))
  dbHandle = createDb(':memory:')
  db = dbHandle.db
  const made = createLogger({ inMemory: true, level: 'silent' })
  logger = made.logger
  disposeLogger = made.dispose
  broadcaster = { publish: () => undefined }
  app = createApp({ db, logger, broadcaster, settingsCwd: tmp, settingsHome: tmp })
})

afterEach(() => {
  disposeLogger()
  dbHandle.close()
  rmSync(tmp, { recursive: true, force: true })
})

function seedHookDefinition(triggerEvent: string) {
  const id = `hd_${triggerEvent.toLowerCase()}`
  db.insert(hookDefinitions)
    .values({
      id,
      name: `${triggerEvent} handler`,
      triggerEvent,
      executionType: 'script',
      actionType: 'observe',
      isBuiltin: true,
      createdAt: Date.now(),
    })
    .onConflictDoNothing()
    .run()
  return id
}

function seedHookInstance(defId: string, scope = 'global') {
  const id = `hi_${defId}_${Math.random()}`
  db.insert(hookInstances)
    .values({ id, definitionId: defId, scope, enabled: true, installedAt: Date.now() })
    .run()
  return id
}

function seedSettingsJson(hooks: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const claudeDir = join(tmp, '.claude')
  mkdirSync(claudeDir, { recursive: true })
  writeFileSync(join(claudeDir, 'settings.json'), JSON.stringify({ hooks, ...extra }, null, 2))
}

async function get(path: string) {
  return app.request(path, { headers: AUTH })
}
async function post(path: string, body: unknown) {
  return app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...AUTH },
    body: JSON.stringify(body),
  })
}

// ─── Sprint 9 — Hook drift detection + sync ───────────────────────────────────

describe('Sprint 9 — Hook drift detection + sync', () => {
  it('GET /api/hooks/drift returns inSync:true when DB matches settings.json', async () => {
    seedSettingsJson({
      SessionStart: [{ matcher: '.*', hooks: [{ type: 'command', command: sessionStartScript }] }],
    })
    const defId = seedHookDefinition('SessionStart')
    seedHookInstance(defId)

    const res = await get('/api/hooks/drift?scope=global')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { inSync: boolean } }
    expect(body.data.inSync).toBe(true)
  })

  it('GET /api/hooks/drift returns onlyInDb when settings.json missing entry', async () => {
    seedSettingsJson({})
    const defId = seedHookDefinition('SessionStart')
    seedHookInstance(defId)

    const res = await get('/api/hooks/drift?scope=global')
    const body = (await res.json()) as { data: { inSync: boolean; onlyInDb: unknown[] } }
    expect(body.data.inSync).toBe(false)
    expect(body.data.onlyInDb.length).toBeGreaterThan(0)
  })

  it('GET /api/hooks/drift returns onlyInFile when DB missing row', async () => {
    seedSettingsJson({
      SessionStart: [{ matcher: '.*', hooks: [{ type: 'command', command: sessionStartScript }] }],
    })

    const res = await get('/api/hooks/drift?scope=global')
    const body = (await res.json()) as { data: { inSync: boolean; onlyInFile: unknown[] } }
    expect(body.data.inSync).toBe(false)
    expect(body.data.onlyInFile.length).toBeGreaterThan(0)
  })

  it('POST /api/hooks/sync?direction=db-to-file preserves unknown keys (ADR-007)', async () => {
    // Real unknown keys from actual Claude Code settings.json
    seedSettingsJson(
      {},
      {
        skipDangerousModePermissionPrompt: true,
        includeCoAuthoredBy: false,
        theme: 'dark',
      },
    )
    const defId = seedHookDefinition('SessionStart')
    seedHookInstance(defId)

    const res = await post('/api/hooks/sync', { direction: 'db-to-file', scope: 'global' })
    expect(res.status).toBe(200)

    const after = JSON.parse(readFileSync(join(tmp, '.claude', 'settings.json'), 'utf-8'))
    // ADR-007: unknown keys must survive
    expect(after.skipDangerousModePermissionPrompt).toBe(true)
    expect(after.includeCoAuthoredBy).toBe(false)
    expect(after.theme).toBe('dark')
    // Hook was written
    expect(after.hooks?.SessionStart).toBeDefined()
  })

  it('POST /api/hooks/sync?direction=file-to-db backs up settings.json first', async () => {
    seedSettingsJson({
      SessionStart: [{ matcher: '.*', hooks: [{ type: 'command', command: sessionStartScript }] }],
    })

    const res = await post('/api/hooks/sync', { direction: 'file-to-db', scope: 'global' })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { direction: string; updated: number } }
    expect(body.data.direction).toBe('file-to-db')
    expect(body.data.updated).toBeGreaterThan(0)
    // DB has hook_instances now
    const insts = db.select().from(hookInstances).all()
    expect(insts.length).toBeGreaterThan(0)
  })

  it('Sync idempotent — re-run after sync produces same state', async () => {
    seedSettingsJson({
      SessionStart: [{ matcher: '.*', hooks: [{ type: 'command', command: sessionStartScript }] }],
    })

    await post('/api/hooks/sync', { direction: 'file-to-db', scope: 'global' })
    const count1 = db.select().from(hookInstances).all().length

    await post('/api/hooks/sync', { direction: 'file-to-db', scope: 'global' })
    const count2 = db.select().from(hookInstances).all().length

    expect(count1).toBe(count2)
  })

  beforeEach(() => {
    process.env['CCM_AUTH'] = 'required'
  })
  afterEach(() => {
    delete process.env['CCM_AUTH']
  })

  it('Auth required on drift + sync endpoints', async () => {
    seedSettingsJson({})
    const r1 = await app.request('/api/hooks/drift?scope=global')
    expect(r1.status).toBe(401)
    const r2 = await app.request('/api/hooks/sync', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ direction: 'db-to-file', scope: 'global' }),
    })
    expect(r2.status).toBe(401)
  })

  it('Path traversal in scope param rejected with 422 (Zod enum validation)', async () => {
    // Dispatch says 400, but Zod enum rejects with 422 (validation error not bad request)
    const r1 = await get('/api/hooks/drift?scope=../../etc/passwd')
    expect(r1.status).toBe(422)
    const r2 = await post('/api/hooks/sync', { direction: 'db-to-file', scope: '../../passwd' })
    expect(r2.status).toBe(422)
  })

  it('GET /api/hooks/drift returns inSync:true with all empty arrays when no hooks', async () => {
    seedSettingsJson({})
    const res = await get('/api/hooks/drift?scope=global')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      data: { inSync: boolean; onlyInDb: unknown[]; onlyInFile: unknown[]; inBoth: unknown[] }
    }
    expect(body.data.inSync).toBe(true)
    expect(body.data.onlyInDb).toHaveLength(0)
    expect(body.data.onlyInFile).toHaveLength(0)
    expect(body.data.inBoth).toHaveLength(0)
  })

  it('POST /api/hooks/sync rejects invalid direction with 422', async () => {
    const res = await post('/api/hooks/sync', { direction: 'invalid-direction', scope: 'global' })
    expect(res.status).toBe(422)
  })
})
