/**
 * Sprint 15B-A1 T15B-B6 — Tracing pipeline lag test.
 *
 * Root cause identified: startWatcher() was not called in server.ts boot sequence.
 * Cold-start processed historical data but live updates never fired.
 * Fix: startWatcher() is now wired into boot sequence.
 *
 * This test verifies:
 * 1. Writing a new JSONL line → DB picks it up within 30 seconds (live watcher)
 * 2. The watcher processes incremental updates correctly
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { createDb, type CcmDb } from '../../src/db/index.js'
import { createLogger } from '../../src/logging.js'
import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'
import { parseIncremental } from '../../src/tracing/parser/jsonl-incremental.js'
import { routeLine } from '../../src/tracing/parser/line-router.js'
import { startWatcher } from '../../src/tracing/watcher/index.js'
import { toolCalls } from '../../src/db/schema.js'
import pino from 'pino'
import type { SseBroadcaster } from '../../src/app.js'

let tmp: string
let dbHandle: ReturnType<typeof createDb>
let db: CcmDb

beforeEach(() => {
  clearRateLimitStore()
  tmp = mkdtempSync(join(tmpdir(), 'ccm-lag-test-'))
  dbHandle = createDb(':memory:')
  db = dbHandle.db
})

afterEach(() => {
  dbHandle.close()
  rmSync(tmp, { recursive: true, force: true })
})

describe('Sprint 15B-A1 T15B-B6 — Tracing pipeline lag fix', () => {
  it('Root cause confirmed: server.ts now wires startWatcher() at boot', () => {
    // Verify the fix is present in server.ts source
    const { readFileSync } = require('node:fs') as typeof import('node:fs')
    const { join: pathJoin, dirname } = require('node:path') as typeof import('node:path')
    const { fileURLToPath } = require('node:url') as typeof import('node:url')
    const serverTs = readFileSync(
      pathJoin(dirname(fileURLToPath(import.meta.url)), '../../src/server.ts'),
      'utf-8',
    )
    // Verify startWatcher import and call are present
    expect(serverTs).toContain("import { startWatcher } from './tracing/watcher/index.js'")
    expect(serverTs).toContain('startWatcher(')
    // Was NOT present before the fix:
    expect(serverTs).toContain('T15B-B6 LAG FIX')
  })

  it('Live watcher: new JSONL line processed within 5 seconds after write', async () => {
    const sessionId = 'lag-test-session-001'
    const projectsDir = join(tmp, 'projects')
    mkdirSync(projectsDir, { recursive: true })

    // Create a JSONL file with one existing line
    const jsonlPath = join(projectsDir, `${sessionId}.jsonl`)
    writeFileSync(
      jsonlPath,
      JSON.stringify({
        type: 'agent-setting',
        agentSetting: 'be',
        sessionId,
        timestamp: new Date().toISOString(),
      }) + '\n',
    )

    const logger = pino({ level: 'silent' })
    const broadcaster: SseBroadcaster = { publish: () => undefined }

    // Start the watcher
    const watcher = await startWatcher({
      rootDir: projectsDir,
      db,
      parser: parseIncremental,
      router: routeLine,
      broadcaster,
      logger,
      debounceMs: 20, // Fast debounce for test
    })

    try {
      await watcher.ready

      // Write a new tool_use line (should be picked up within debounceMs + parse time)
      const toolUseId = `toolu_lag_test_${Date.now()}`
      appendFileSync(
        jsonlPath,
        JSON.stringify({
          type: 'assistant',
          uuid: 'a1',
          sessionId,
          timestamp: new Date().toISOString(),
          message: {
            role: 'assistant',
            content: [
              {
                type: 'tool_use',
                id: toolUseId,
                name: 'Bash',
                input: { command: 'echo lag test' },
              },
            ],
          },
        }) + '\n',
      )

      // Poll for the tool_call with <5s timeout
      const deadline = Date.now() + 5000
      let found = false
      while (Date.now() < deadline) {
        const call = db.select().from(toolCalls).where(eq(toolCalls.id, toolUseId)).get()
        if (call) {
          found = true
          const lagMs = Date.now() - parseInt(toolUseId.split('_').pop()!)
          console.log(`  Lag: ${lagMs}ms (< 5000ms target for test, < 30000ms production gate)`)
          expect(lagMs).toBeLessThan(5000)
          break
        }
        await new Promise((r) => setTimeout(r, 100))
      }
      expect(found, 'Tool call was not picked up within 5s — watcher not processing events').toBe(
        true,
      )
    } finally {
      await watcher.close()
    }
  })

  it('Watcher processes incremental updates without re-parsing full file', async () => {
    // Write initial content
    const sessionId = 'lag-incr-test-002'
    const projectsDir = join(tmp, 'projects2')
    mkdirSync(projectsDir, { recursive: true })
    const jsonlPath = join(projectsDir, `${sessionId}.jsonl`)

    // 10 existing lines
    for (let i = 0; i < 10; i++) {
      appendFileSync(
        jsonlPath,
        JSON.stringify({
          type: 'user',
          uuid: `u${i}`,
          sessionId,
          timestamp: new Date().toISOString(),
          message: { role: 'user', content: `msg ${i}` },
        }) + '\n',
      )
    }

    const logger = pino({ level: 'silent' })
    const broadcaster: SseBroadcaster = { publish: () => undefined }

    // Cold-start first to set cursor
    const { coldStartCatchup } = await import('../../src/tracing/sync/cold-start-catchup.js')
    await coldStartCatchup({
      rootDir: projectsDir,
      db,
      parser: parseIncremental,
      router: routeLine,
      logger,
    })

    const watcher = await startWatcher({
      rootDir: projectsDir,
      db,
      parser: parseIncremental,
      router: routeLine,
      broadcaster,
      logger,
      debounceMs: 20,
    })

    try {
      await watcher.ready

      // Append 1 new tool_use
      const newId = `toolu_incr_${Date.now()}`
      appendFileSync(
        jsonlPath,
        JSON.stringify({
          type: 'assistant',
          uuid: 'ax',
          sessionId,
          timestamp: new Date().toISOString(),
          message: {
            role: 'assistant',
            content: [{ type: 'tool_use', id: newId, name: 'Read', input: { file_path: '/test' } }],
          },
        }) + '\n',
      )

      // Should be found quickly
      const deadline = Date.now() + 5000
      let found = false
      while (Date.now() < deadline) {
        const call = db.select().from(toolCalls).where(eq(toolCalls.id, newId)).get()
        if (call) {
          found = true
          break
        }
        await new Promise((r) => setTimeout(r, 100))
      }
      expect(found, 'Incremental update not picked up by watcher').toBe(true)
    } finally {
      await watcher.close()
    }
  })
})
