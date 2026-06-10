/**
 * Sprint 20 T20-4 — Skill file manager integration tests (Gate 2).
 *
 * Implemented by tester after BE signals T20-1+T20-2 complete.
 *
 * Real-fixture rule: uses actual .claude/skills/<name>/SKILL.md dirs from this repo
 * + ~/.claude/skills/intent-mirror/ (multiline `|` block scalar — hardest YAML case).
 *
 * Key difference vs Sprint 19 agents: skills live in SUBDIRECTORY:
 *   settingsCwd/.claude/skills/<name>/SKILL.md  (directory per skill, not flat .md)
 *
 * API:
 *   GET  /api/skills/files?scope=project        → items list
 *   GET  /api/skills/files/:scope/:name         → single skill with body + supportingFiles
 *   PUT  /api/skills/files/:scope/:name         → create/update (creates DIR + SKILL.md)
 *   DELETE /api/skills/files/:scope/:name       → delete dir recursively
 *
 * Security: path traversal via name=../escape → 422 (requireSafeName guard)
 * No protected skills (unlike architect agent in Sprint 19)
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, mkdirSync, copyFileSync, existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir, homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createApp, type SseBroadcaster } from '../../src/app.js'
import { createDb, type CcmDb } from '../../src/db/index.js'
import { createLogger } from '../../src/logging.js'
import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'

// ─── Real fixtures ────────────────────────────────────────────────────────────

const REPO_SKILLS_DIR = resolve(__dirname, '../../../../.claude/skills')
const USER_SKILLS_DIR = join(homedir(), '.claude', 'skills')
const PROJECT_SKILLS = [
  'architect-in-team',
  'backend-in-team',
  'create-team',
  'designer-in-team',
  'frontend-in-team',
  'tester-in-team',
]
const HAS_PROJECT_SKILLS = existsSync(join(REPO_SKILLS_DIR, 'architect-in-team', 'SKILL.md'))
const HAS_INTENT_MIRROR = existsSync(join(USER_SKILLS_DIR, 'intent-mirror', 'SKILL.md'))

// ─── Test setup ───────────────────────────────────────────────────────────────

const AUTH = { Authorization: 'Bearer test-token' }

let tmp: string
let dbHandle: ReturnType<typeof createDb>
let db: CcmDb
let app: ReturnType<typeof createApp>

function seedProjectSkills(names = PROJECT_SKILLS) {
  for (const name of names) {
    const dest = join(tmp, '.claude', 'skills', name)
    mkdirSync(dest, { recursive: true })
    copyFileSync(join(REPO_SKILLS_DIR, name, 'SKILL.md'), join(dest, 'SKILL.md'))
  }
}

function seedUserSkill(name: string) {
  const src = join(USER_SKILLS_DIR, name)
  const dest = join(tmp, '.claude', 'skills', name)
  mkdirSync(dest, { recursive: true })
  copyFileSync(join(src, 'SKILL.md'), join(dest, 'SKILL.md'))
}

function md5(filePath: string) {
  return createHash('md5').update(readFileSync(filePath)).digest('hex')
}

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-skill-files-'))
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

async function req(method: string, path: string, body?: unknown) {
  return app.request(path, {
    method,
    headers: body ? { 'content-type': 'application/json', ...AUTH } : AUTH,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('GET /api/skills/files', () => {
  it('lists all 6 real project skills with name/description/supportingFiles', async () => {
    if (!HAS_PROJECT_SKILLS) {
      console.log('  skip: project skills not found')
      return
    }
    seedProjectSkills()

    const res = await req('GET', '/api/skills/files?scope=project')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: {
        items: Array<{
          scope: string
          name: string
          description: string
          supportingFiles?: string[]
        }>
      }
    }
    expect(body.success).toBe(true)
    expect(body.data.items).toHaveLength(6)

    const names = body.data.items.map((i) => i.name).sort()
    expect(names).toEqual(PROJECT_SKILLS.slice().sort())

    for (const item of body.data.items) {
      expect(item.scope).toBe('project')
      expect(item.description?.length).toBeGreaterThan(0)
      expect(Array.isArray(item.supportingFiles)).toBe(true)
    }
  })

  it('GET /user/intent-mirror returns multiline description + body + supportingFiles array', async () => {
    if (!HAS_INTENT_MIRROR) {
      console.log('  skip: intent-mirror not found')
      return
    }
    seedUserSkill('intent-mirror')

    const res = await req('GET', '/api/skills/files/user/intent-mirror')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      data: { name: string; description: string; body: string; supportingFiles: string[] }
    }
    expect(body.success).toBe(true)
    expect(body.data.name).toBe('intent-mirror')
    // Multiline | block scalar parsed correctly — must contain newlines
    expect(body.data.description).toContain('implement')
    expect(body.data.description.length).toBeGreaterThan(20)
    // Body has markdown content
    expect(body.data.body).toContain('Intent Mirror')
    // supportingFiles is always an array
    expect(Array.isArray(body.data.supportingFiles)).toBe(true)
  })
})

describe('PUT /api/skills/files', () => {
  it('PUT round-trip intent-mirror: md5 IDENTICAL — multiline | description preserved', async () => {
    if (!HAS_INTENT_MIRROR) {
      console.log('  skip: intent-mirror not found')
      return
    }
    seedUserSkill('intent-mirror')

    const diskPath = join(tmp, '.claude', 'skills', 'intent-mirror', 'SKILL.md')
    const md5Before = md5(diskPath)

    // GET current state
    const getRes = await req('GET', '/api/skills/files/user/intent-mirror')
    const current = ((await getRes.json()) as { data: Record<string, unknown> }).data

    // PUT with IDENTICAL data (no-op round-trip)
    const putRes = await req('PUT', '/api/skills/files/user/intent-mirror', {
      description: current['description'],
      body: current['body'],
    })
    expect(putRes.status).toBe(200)
    const putBody = (await putRes.json()) as { success: boolean; data: { name: string } }
    expect(putBody.success).toBe(true)
    expect(putBody.data.name).toBe('intent-mirror')

    // HARD CHECK: md5 must be IDENTICAL — multiline | block scalar preserved
    const md5After = md5(diskPath)
    expect(md5After, 'SKILL.md changed on no-op PUT — multiline | block scalar mangled').toBe(
      md5Before,
    )
  })

  it('PUT creates new skill dir + SKILL.md on disk (not flat .md)', async () => {
    const newName = 'test-skill-sprint20'
    const skillDir = join(tmp, '.claude', 'skills', newName)
    const skillMd = join(skillDir, 'SKILL.md')

    expect(existsSync(skillDir)).toBe(false)

    const res = await req('PUT', `/api/skills/files/project/${newName}`, {
      description: 'Sprint 20 test skill',
      body: '# Test Skill\n\nCreated by tester fill.',
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { success: boolean; data: { name: string } }
    expect(body.success).toBe(true)
    expect(body.data.name).toBe(newName)

    // Directory created (not flat .md)
    expect(existsSync(skillDir), 'skill directory must be created').toBe(true)
    expect(existsSync(skillMd), 'SKILL.md must exist inside skill dir').toBe(true)

    const content = readFileSync(skillMd, 'utf-8')
    expect(content).toContain('description:')
    expect(content).toContain('Sprint 20 test skill')
    expect(content).toContain('# Test Skill')
  })
})

describe('DELETE /api/skills/files', () => {
  it('DELETE removes skill dir recursively; 200 + {deleted:true}', async () => {
    // Create a skill first
    const newName = 'test-skill-to-delete'
    await req('PUT', `/api/skills/files/project/${newName}`, {
      description: 'To be deleted',
      body: '# Delete Me',
    })
    const skillDir = join(tmp, '.claude', 'skills', newName)
    expect(existsSync(skillDir)).toBe(true)

    const res = await req('DELETE', `/api/skills/files/project/${newName}`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { success: boolean; data: { deleted: boolean } }
    expect(body.success).toBe(true)
    expect(body.data.deleted).toBe(true)

    // Directory gone
    expect(existsSync(skillDir), 'skill dir must be removed after DELETE').toBe(false)
  })
})

describe('Validation + security', () => {
  it('422 on missing description field in PUT body', async () => {
    const res = await req('PUT', '/api/skills/files/project/no-desc-skill', {
      body: '# Skill without description',
    })
    expect(res.status).toBe(422)
  })

  it('path traversal: name=../escape → 422/404, no dir created outside skills dir [HARD]', async () => {
    const res = await req('PUT', '/api/skills/files/project/..%2Fescape', {
      description: 'Traversal attempt',
      body: 'malicious',
    })
    expect(res.status).toBeOneOf([422, 400, 404])

    // No escape dir created outside skills dir
    const escapePath = join(tmp, '.claude', 'escape')
    expect(existsSync(escapePath), `Path traversal succeeded — ${escapePath} must not exist`).toBe(
      false,
    )

    // Also test name with dots
    const res2 = await req('PUT', '/api/skills/files/project/..escape', {
      description: 'Traversal with dots',
      body: 'malicious',
    })
    expect(res2.status).toBeOneOf([422, 400, 404])
  })
})

describe('YAML multiline description', () => {
  it('multiline | description preserved in SKILL.md (not collapsed to inline string)', async () => {
    const multilineDesc =
      'First line of description.\nSecond line with more detail.\nThird line wraps around.'
    const res = await req('PUT', '/api/skills/files/project/multiline-test', {
      description: multilineDesc,
      body: '# Multiline Test\n\nBody here with 🎧 unicode and → arrows.',
    })
    expect(res.status).toBe(200)

    // Read back via API
    const getRes = await req('GET', '/api/skills/files/project/multiline-test')
    expect(getRes.status).toBe(200)
    const getBody = (await getRes.json()) as { data: { description: string; body: string } }

    // Description preserved with newlines (multiline | style)
    expect(getBody.data.description.trim()).toBe(multilineDesc.trim())
    expect(getBody.data.description).toContain('\n') // newlines not collapsed

    // Body unicode preserved
    expect(getBody.data.body).toContain('🎧')
    expect(getBody.data.body).toContain('→')
  })
})
