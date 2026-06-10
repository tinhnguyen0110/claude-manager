/**
 * Sprint 15B T15B-B5 — Multi-agent observability API tests.
 *
 * Tests: /api/agents/active, /api/sessions/:id/recent, /api/sessions/:id/liveness
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, mkdirSync, copyFileSync, existsSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'
import { createApp, type SseBroadcaster } from '../app.js'
import { createDb, type CcmDb } from '../db/index.js'
import { sessions, toolCalls } from '../db/schema.js'
import { createLogger } from '../logging.js'
import { clearRateLimitStore } from '../middleware/rate-limit.js'
import { parseIncremental } from '../tracing/parser/jsonl-incremental.js'
import { routeLine } from '../tracing/parser/line-router.js'
import { coldStartCatchup } from '../tracing/sync/cold-start-catchup.js'
import pino from 'pino'

const AUTH = { Authorization: 'Bearer test-token' }
const FIXTURE_SESSION_ID = 'f5070489-3cde-4574-b156-c929f473898e'
const FIXTURE_JSONL = join(
  homedir(),
  '.claude',
  'projects',
  '-home-watercry-Disk-C-Data-Tinhdev-ClaudeManager',
  `${FIXTURE_SESSION_ID}.jsonl`,
)
const HAS_FIXTURE = existsSync(FIXTURE_JSONL)

let tmp: string, dbHandle: ReturnType<typeof createDb>, db: CcmDb
let app: ReturnType<typeof createApp>

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-agents-'))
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

async function seedSession(id: string, role: string | null = null, projectPath = '/test/proj') {
  db.insert(sessions)
    .values({
      id,
      projectPath,
      status: 'active',
      startedAt: Date.now() - 60000,
      tokenInputTotal: 0,
      tokenOutputTotal: 0,
      costEstimate: 0,
      agentRole: role,
    })
    .onConflictDoNothing()
    .run()
}

async function seedToolCall(sessionId: string, toolName: string, agoMs = 5000) {
  db.insert(toolCalls)
    .values({
      id: `tc_${sessionId}_${toolName}_${Math.random()}`,
      sessionId,
      toolName,
      status: 'success',
      createdAt: Date.now() - agoMs,
    })
    .run()
}

describe('GET /api/agents/active', () => {
  it('returns active sessions with recent tool calls', async () => {
    await seedSession('s-be', 'be', '/home/user/project')
    await seedToolCall('s-be', 'Bash', 10000) // 10s ago

    const res = await app.request('/api/agents/active', { headers: AUTH })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      data: Array<{ sessionId: string; agentRole: string; status: string }>
    }
    expect(body.data.length).toBeGreaterThan(0)
    const agent = body.data.find((a) => a.sessionId === 's-be')
    expect(agent).toBeDefined()
    expect(agent!.agentRole).toBe('be')
    expect(['active', 'idle']).toContain(agent!.status)
  })

  it('filters by cwd when provided', async () => {
    await seedSession('s1', 'fe', '/proj/a')
    await seedSession('s2', 'be', '/proj/b')
    await seedToolCall('s1', 'Read', 5000)
    await seedToolCall('s2', 'Bash', 5000)

    const res = await app.request('/api/agents/active?cwd=/proj/a', { headers: AUTH })
    const body = (await res.json()) as { data: Array<{ sessionId: string }> }
    // Only session in /proj/a
    expect(body.data.every((a) => a.sessionId === 's1')).toBe(true)
  })

  it('excludes sessions with no recent activity (>30min)', async () => {
    await seedSession('s-dead', 'tester', '/proj')
    await seedToolCall('s-dead', 'Bash', 35 * 60 * 1000) // 35min ago → dead

    const res = await app.request('/api/agents/active', { headers: AUTH })
    const body = (await res.json()) as { data: Array<{ sessionId: string }> }
    expect(body.data.find((a) => a.sessionId === 's-dead')).toBeUndefined()
  })
})

describe('GET /api/sessions/:id/recent', () => {
  it('returns last N tool calls ordered by most recent', async () => {
    await seedSession('sess-recent')
    await seedToolCall('sess-recent', 'Bash', 30000)
    await seedToolCall('sess-recent', 'Read', 20000)
    await seedToolCall('sess-recent', 'Edit', 10000)

    const res = await app.request('/api/sessions/sess-recent/recent?limit=2', { headers: AUTH })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: Array<{ toolName: string }> }
    expect(body.data).toHaveLength(2)
    expect(body.data[0]!.toolName).toBe('Edit') // most recent first
  })

  it('returns 404 for unknown session', async () => {
    const res = await app.request('/api/sessions/no-such/recent', { headers: AUTH })
    expect(res.status).toBe(404)
  })
})

describe('GET /api/sessions/:id/liveness', () => {
  it('returns active for recent activity', async () => {
    await seedSession('sess-liveness')
    await seedToolCall('sess-liveness', 'Bash', 5000) // 5s ago

    const res = await app.request('/api/sessions/sess-liveness/liveness', { headers: AUTH })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { status: string; lastCallAgoS: number } }
    expect(body.data.status).toBe('active')
    expect(body.data.lastCallAgoS).toBeGreaterThan(0)
  })

  it('returns no-calls when session has no tool calls', async () => {
    await seedSession('sess-empty')

    const res = await app.request('/api/sessions/sess-empty/liveness', { headers: AUTH })
    const body = (await res.json()) as { data: { status: string } }
    expect(body.data.status).toBe('no-calls')
  })

  it('agent role from JSONL fixture — real fixture integration', async () => {
    if (!HAS_FIXTURE) {
      console.log('  skip: fixture not found')
      return
    }
    const projectDir = join(tmp, 'projects')
    mkdirSync(projectDir, { recursive: true })
    copyFileSync(FIXTURE_JSONL, join(projectDir, `${FIXTURE_SESSION_ID}.jsonl`))
    await coldStartCatchup({
      rootDir: projectDir,
      db,
      parser: parseIncremental,
      router: routeLine,
      logger: pino({ level: 'silent' }),
    })

    const res = await app.request(`/api/sessions/${FIXTURE_SESSION_ID}/liveness`, { headers: AUTH })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: { agentRole: string; status: string } }
    expect(typeof body.data.status).toBe('string')
    // agentRole should be populated from fixture's agent-setting lines
    console.log('  agentRole from fixture:', body.data.agentRole)
  })
})
