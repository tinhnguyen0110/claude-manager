/**
 * Tests for T5 watcher sub-modules:
 *   - subagent-walker (pure path parsing)
 *   - promotion-rules (pure state machine)
 *   - chokidar-passive (filesystem integration, synthetic tmpdir)
 *   - tier1-active (filesystem integration, synthetic tmpdir)
 *   - watcher/index wiring (mocked parser/db/broadcaster)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pino from 'pino'

import { isSubagentFile, discoverSubagents } from './subagent-walker.js'
import { createPromotionRules } from './promotion-rules.js'
import { startPassiveWatcher } from './chokidar-passive.js'
import { createTier1Manager } from './tier1-active.js'

const SILENT_LOGGER = pino({ level: 'silent' })

// ─── Subagent walker ─────────────────────────────────────────────────────────

describe('isSubagentFile', () => {
  it('returns SubagentInfo for valid subagent path', () => {
    const path =
      '/home/dev/.claude/projects/-encoded/53d343d9-df39-4632-94de-9e862c42a525/subagents/agent-ab97a5d0798bcc8a5.jsonl'
    const info = isSubagentFile(path)
    expect(info).not.toBeNull()
    expect(info!.parentSessionId).toBe('53d343d9-df39-4632-94de-9e862c42a525')
    expect(info!.agentId).toBe('ab97a5d0798bcc8a5')
    expect(info!.companionPath).toBe(path)
  })

  it('returns null for regular session file (not in subagents/ dir)', () => {
    const path = '/home/dev/.claude/projects/-encoded/53d343d9-df39-4632-94de-9e862c42a525.jsonl'
    expect(isSubagentFile(path)).toBeNull()
  })

  it('returns null for file in subagents/ but not agent-*.jsonl pattern', () => {
    const path =
      '/home/dev/.claude/projects/-encoded/53d343d9-df39-4632-94de-9e862c42a525/subagents/metadata.json'
    expect(isSubagentFile(path)).toBeNull()
  })

  it('returns null when parent dir is not a UUID', () => {
    const path = '/some/dir/not-a-uuid/subagents/agent-ab97a5d0798bcc8a5.jsonl'
    expect(isSubagentFile(path)).toBeNull()
  })

  it('handles Windows-style separators gracefully (no crash)', () => {
    // Should not throw even if path format is unexpected
    expect(() => isSubagentFile('C:\\some\\path\\agent-ab97a5d0798bcc8a5.jsonl')).not.toThrow()
  })
})

describe('discoverSubagents', () => {
  let tmpDir: string

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'ccm-subagent-test-'))
  })

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true })
  })

  it('discovers subagent files in synthetic tree', async () => {
    // Build: tmpDir/<encoded>/<uuid>/subagents/agent-<id>.jsonl
    const encoded = '-home-dev-project'
    const parentUuid = '53d343d9-df39-4632-94de-9e862c42a525'
    const agentId = 'ab97a5d0798bcc8a5'
    const subagentsDir = join(tmpDir, encoded, parentUuid, 'subagents')
    mkdirSync(subagentsDir, { recursive: true })
    writeFileSync(join(subagentsDir, `agent-${agentId}.jsonl`), '{"type":"user"}\n')

    const result = await discoverSubagents(tmpDir)
    expect(result).toHaveLength(1)
    expect(result[0]!.parentSessionId).toBe(parentUuid)
    expect(result[0]!.agentId).toBe(agentId)
  })

  it('returns empty array for missing rootDir', async () => {
    const result = await discoverSubagents('/does-not-exist-xyz-abc')
    expect(result).toHaveLength(0)
  })

  it('skips .meta.json files (not agent JSONL)', async () => {
    const encoded = '-proj'
    const uuid = 'c1cc5de5-9ead-48df-89c5-78e4a735b91d'
    const subagentsDir = join(tmpDir, encoded, uuid, 'subagents')
    mkdirSync(subagentsDir, { recursive: true })
    // Add both a real jsonl and a meta file
    writeFileSync(join(subagentsDir, 'agent-ab97a5d0798bcc8a5.jsonl'), '{"type":"user"}\n')
    writeFileSync(join(subagentsDir, 'agent-ab97a5d0798bcc8a5.meta.json'), '{}')

    const result = await discoverSubagents(tmpDir)
    expect(result).toHaveLength(1)
  })
})

// ─── Promotion rules ─────────────────────────────────────────────────────────

describe('createPromotionRules', () => {
  it('promotes file after event within active window', () => {
    const rules = createPromotionRules({ activeWindowMs: 5 * 60_000, logger: SILENT_LOGGER })
    const now = Date.now()
    rules.onFileEvent('/some/file.jsonl')
    const decisions = rules.evaluate(now + 100)
    expect(decisions).toHaveLength(1)
    expect(decisions[0]!.nextTier).toBe('active')
    expect(decisions[0]!.path).toBe('/some/file.jsonl')
  })

  it('demotes file after active window expires', () => {
    const rules = createPromotionRules({ activeWindowMs: 1000, logger: SILENT_LOGGER })
    rules.onFileEvent('/some/file.jsonl')
    // Immediately after event → active
    const d1 = rules.evaluate(Date.now() + 100)
    expect(d1[0]!.nextTier).toBe('active')

    // After window expires → passive
    const d2 = rules.evaluate(Date.now() + 2000)
    expect(d2[0]!.nextTier).toBe('passive')
  })

  it('no decision if tier unchanged', () => {
    const rules = createPromotionRules({ activeWindowMs: 5_000, logger: SILENT_LOGGER })
    rules.onFileEvent('/file.jsonl')
    rules.evaluate() // promote → active
    const d2 = rules.evaluate(Date.now() + 100) // still active → no decision
    expect(d2).toHaveLength(0)
  })

  it('reset() clears all state', () => {
    const rules = createPromotionRules({ activeWindowMs: 60_000, logger: SILENT_LOGGER })
    rules.onFileEvent('/a.jsonl')
    rules.onFileEvent('/b.jsonl')
    expect(rules.getAllPaths()).toHaveLength(2)
    rules.reset()
    expect(rules.getAllPaths()).toHaveLength(0)
  })
})

// ─── chokidar-passive ────────────────────────────────────────────────────────

describe('startPassiveWatcher', () => {
  let tmpDir: string

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'ccm-passive-test-'))
  })

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true })
  })

  it('fires ready and closes without error', async () => {
    const events: string[] = []
    const handle = startPassiveWatcher({
      rootDir: tmpDir,
      onFileEvent: (path, event) => {
        events.push(`${event}:${path}`)
      },
      logger: SILENT_LOGGER,
    })
    await handle.ready
    await handle.close()
  }, 15_000)

  it('detects change event on new .jsonl file', async () => {
    const events: Array<{ path: string; event: string }> = []
    const handle = startPassiveWatcher({
      rootDir: tmpDir,
      onFileEvent: (path, event) => {
        events.push({ path, event })
      },
      logger: SILENT_LOGGER,
    })
    await handle.ready

    // Write a jsonl file inside watched dir
    const testFile = join(tmpDir, 'test-session.jsonl')
    writeFileSync(testFile, '{"type":"user"}\n')

    // Wait for event (chokidar's inotify p99=1ms + safety margin)
    await new Promise((r) => setTimeout(r, 200))
    await handle.close()

    // Should have received 'add' event for the new file
    expect(events.some((e) => e.path === testFile && e.event === 'add')).toBe(true)
  }, 15_000)

  it('does NOT fire for non-jsonl files', async () => {
    const events: string[] = []
    const handle = startPassiveWatcher({
      rootDir: tmpDir,
      onFileEvent: (path) => {
        events.push(path)
      },
      logger: SILENT_LOGGER,
    })
    await handle.ready

    writeFileSync(join(tmpDir, 'notes.txt'), 'ignored')
    await new Promise((r) => setTimeout(r, 200))
    await handle.close()

    expect(events).toHaveLength(0)
  }, 15_000)
})

// ─── tier1-active ─────────────────────────────────────────────────────────────

describe('createTier1Manager', () => {
  let tmpDir: string

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'ccm-tier1-test-'))
  })

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true })
  })

  it('promotes and detects change event', async () => {
    const detectedPaths: string[] = []
    const mgr = createTier1Manager({
      onFileEvent: (path) => {
        detectedPaths.push(path)
      },
      logger: SILENT_LOGGER,
    })

    const file = join(tmpDir, 'session.jsonl')
    writeFileSync(file, '')
    mgr.promote(file)
    expect(mgr.isActive(file)).toBe(true)

    appendFileSync(file, '{"type":"user"}\n')
    await new Promise((r) => setTimeout(r, 200))

    mgr.demote(file)
    expect(mgr.isActive(file)).toBe(false)
    expect(detectedPaths).toContain(file)
  }, 10_000)

  it('closeAll() demotes all active handles (no leaks)', () => {
    const mgr = createTier1Manager({ onFileEvent: () => undefined, logger: SILENT_LOGGER })
    const files = [join(tmpDir, 'a.jsonl'), join(tmpDir, 'b.jsonl')]
    for (const f of files) {
      writeFileSync(f, '')
      mgr.promote(f)
    }
    expect(mgr.getActive()).toHaveLength(2)
    mgr.closeAll()
    expect(mgr.getActive()).toHaveLength(0)
  })

  it('promote is idempotent (no double handles)', () => {
    const mgr = createTier1Manager({ onFileEvent: () => undefined, logger: SILENT_LOGGER })
    const file = join(tmpDir, 'idem.jsonl')
    writeFileSync(file, '')
    const h1 = mgr.promote(file)
    const h2 = mgr.promote(file)
    expect(h1).toBe(h2) // same handle returned
    mgr.closeAll()
  })
})
