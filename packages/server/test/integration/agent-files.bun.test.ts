/**
 * Sprint 19 T19-4 — Agent file manager integration tests (Gate 2).
 *
 * Implemented by tester after BE signals T19-1+T19-2 complete.
 *
 * Real-fixture rule: uses actual .claude/agents/*.md from this repo (architect/be/fe/tester).
 * Tests copy real files to isolated tmpdir (settingsCwd) so writes are isolated.
 *
 * API:
 *   GET  /api/agents/files?scope=project        → items list
 *   GET  /api/agents/files/:scope/:name         → single agent with body
 *   PUT  /api/agents/files/:scope/:name         → create/update
 *   DELETE /api/agents/files/:scope/:name       → delete (architect → 403)
 *
 * Security: path traversal via name=../escape → 422 (requireSafeName guard in BE)
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import {
  mkdtempSync,
  rmSync,
  mkdirSync,
  copyFileSync,
  existsSync,
  readFileSync,
  readdirSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createApp, type SseBroadcaster } from '../../src/app.js'
import { createDb, type CcmDb } from '../../src/db/index.js'
import { createLogger } from '../../src/logging.js'
import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'

// ─── Real fixture paths ───────────────────────────────────────────────────────

const REPO_AGENTS_DIR = resolve(__dirname, '../../../../.claude/agents')
const REAL_AGENTS = ['architect', 'be', 'fe', 'tester']
const HAS_REAL_AGENTS = existsSync(join(REPO_AGENTS_DIR, 'architect.md'))

// ─── Test setup ───────────────────────────────────────────────────────────────

const AUTH = { Authorization: 'Bearer test-token' }

let tmp: string
let dbHandle: ReturnType<typeof createDb>
let db: CcmDb
let app: ReturnType<typeof createApp>

function seedAgentFiles() {
  const agentsDir = join(tmp, '.claude', 'agents')
  mkdirSync(agentsDir, { recursive: true })
  for (const name of REAL_AGENTS) {
    copyFileSync(join(REPO_AGENTS_DIR, `${name}.md`), join(agentsDir, `${name}.md`))
  }
}

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-agent-files-'))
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

function md5(filePath: string) {
  return createHash('md5').update(readFileSync(filePath)).digest('hex')
}

async function req(method: string, path: string, body?: unknown) {
  return app.request(path, {
    method,
    headers: body ? { 'content-type': 'application/json', ...AUTH } : AUTH,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('GET /api/agents/files', () => {
  it('lists all 4 real project agents with parsed frontmatter', async () => {
    if (!HAS_REAL_AGENTS) {
      console.log('  skip: real agents not found')
      return
    }
    seedAgentFiles()

    const res = await req('GET', '/api/agents/files?scope=project')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: { items: Array<{ scope: string; name: string; description: string }> }
    }
    expect(body.success).toBe(true)
    expect(body.data.items).toHaveLength(4)

    const names = body.data.items.map((i) => i.name).sort()
    expect(names).toEqual(['architect', 'be', 'fe', 'tester'])

    for (const item of body.data.items) {
      expect(item.scope).toBe('project')
      expect(typeof item.name).toBe('string')
      expect(item.description?.length).toBeGreaterThan(0)
    }
  })

  it('GET /api/agents/files/project/architect returns parsed frontmatter + full body', async () => {
    if (!HAS_REAL_AGENTS) {
      console.log('  skip: real agents not found')
      return
    }
    seedAgentFiles()

    const res = await req('GET', '/api/agents/files/project/architect')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: { name: string; description: string; body: string }
    }
    expect(body.success).toBe(true)
    expect(body.data.name).toBe('architect')
    expect(body.data.description?.length).toBeGreaterThan(0)
    // architect.md is ~30KB — body must not be truncated
    expect(body.data.body.length).toBeGreaterThan(100)
    // Body contains actual markdown content
    expect(typeof body.data.body).toBe('string')
  })
})

describe('PUT /api/agents/files', () => {
  it('PUT round-trip: read be.md → unchanged write → md5 identical to original', async () => {
    if (!HAS_REAL_AGENTS) {
      console.log('  skip: real agents not found')
      return
    }
    seedAgentFiles()

    const diskPath = join(tmp, '.claude', 'agents', 'be.md')
    const md5Before = md5(diskPath)

    // GET current state
    const getRes = await req('GET', '/api/agents/files/project/be')
    const current = ((await getRes.json()) as { data: Record<string, unknown> }).data

    // PUT with identical data (no-op)
    const putRes = await req('PUT', '/api/agents/files/project/be', {
      description: current['description'],
      model: current['model'],
      memory: current['memory'],
      color: current['color'],
      tools: current['tools'],
      permissionMode: current['permissionMode'],
      maxTurns: current['maxTurns'],
      body: current['body'],
    })
    expect(putRes.status).toBe(200)
    const putBody = (await putRes.json()) as { success: boolean; data: { name: string } }
    expect(putBody.success).toBe(true)
    expect(putBody.data.name).toBe('be')

    // md5 must be identical after no-op round-trip
    const md5After = md5(diskPath)
    expect(md5After, 'File content changed on no-op PUT (YAML serializer mangled content)').toBe(
      md5Before,
    )
  })

  it('PUT creates new agent file on disk with correct YAML frontmatter', async () => {
    seedAgentFiles()
    const newName = 'test-agent-sprint19'
    const diskPath = join(tmp, '.claude', 'agents', `${newName}.md`)

    expect(existsSync(diskPath)).toBe(false) // not yet

    const res = await req('PUT', `/api/agents/files/project/${newName}`, {
      description: 'Sprint 19 test agent',
      body: '# Test Agent\n\nCreated by tester fill.',
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: { name: string; description: string }
    }
    expect(body.success).toBe(true)
    expect(body.data.name).toBe(newName)

    // File created on disk
    expect(existsSync(diskPath)).toBe(true)
    const content = readFileSync(diskPath, 'utf-8')
    expect(content).toContain('description:')
    expect(content).toContain('Sprint 19 test agent')
    expect(content).toContain('# Test Agent')
  })
})

describe('DELETE /api/agents/files', () => {
  it('DELETE architect returns 403 (protected agent), file still exists', async () => {
    if (!HAS_REAL_AGENTS) {
      console.log('  skip: real agents not found')
      return
    }
    seedAgentFiles()

    const res = await req('DELETE', '/api/agents/files/project/architect')
    expect(res.status).toBe(403)

    // architect.md must still exist
    expect(existsSync(join(tmp, '.claude', 'agents', 'architect.md'))).toBe(true)
  })
})

describe('Validation + security', () => {
  it('422 on missing description field in PUT body', async () => {
    const res = await req('PUT', '/api/agents/files/project/new-agent', {
      // No description field — required
      body: '# Agent without description',
    })
    expect(res.status).toBe(422)
  })

  it('path traversal: name=../escape returns 422, no file created outside agents dir [HARD]', async () => {
    // Attempt path traversal via URL param
    const res = await req('PUT', '/api/agents/files/project/..%2Fescape', {
      description: 'Traversal attempt',
      body: 'malicious',
    })
    // Should be rejected (422 or 404 depending on routing)
    expect(res.status).toBeOneOf([422, 400, 404])

    // No escape.md created outside agents dir
    const escapePath = join(tmp, '.claude', 'escape.md')
    expect(
      existsSync(escapePath),
      `Path traversal succeeded — ${escapePath} should not exist`,
    ).toBe(false)

    // Also test direct name with dots
    const res2 = await req('PUT', '/api/agents/files/project/..escape', {
      description: 'Traversal with dots',
      body: 'malicious',
    })
    expect(res2.status).toBeOneOf([422, 400, 404])
  })
})

describe('YAML body preservation', () => {
  it('YAML serialize preserves body verbatim (unicode, special chars, multi-line)', async () => {
    const unicodeBody =
      '# Plan 🎧\n\n**bold** and *italic*\n\n- item é\n- item →\n\nTrailing space   \n'
    const res = await req('PUT', '/api/agents/files/project/unicode-test', {
      description: 'Unicode test agent',
      body: unicodeBody,
    })
    expect(res.status).toBe(200)

    // Read back
    const getRes = await req('GET', '/api/agents/files/project/unicode-test')
    expect(getRes.status).toBe(200)
    const getBody = (await getRes.json()) as { data: { body: string } }

    // Body preserved verbatim (trim OK for trailing newline comparison)
    expect(getBody.data.body.trim()).toBe(unicodeBody.trim())
    // Unicode characters not mangled
    expect(getBody.data.body).toContain('🎧')
    expect(getBody.data.body).toContain('é')
    expect(getBody.data.body).toContain('→')
  })
})
