// Unit tests for `serve` PID handling, `status` reporting, and `logs` tail
// — Sprint 5 / T27. We avoid the full `runServe` boot path here (covered by
// tester's smoke suite) and exercise the bits the dispatch's "≥6 unit tests"
// requirement focuses on: PID utilities, status report shape, log tailing.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInit } from './init.js'
import { runLogs } from './logs.js'
import { runStatus } from './status.js'
import { clearPid, isAlive, readPid, writePid } from '../lib/pid.js'
import { listLogFiles, tailLogs } from '../lib/log-tail.js'
import { resolvePaths } from '../lib/paths.js'

let home: string

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'ccm-t27-'))
})

afterEach(() => {
  rmSync(home, { recursive: true, force: true })
})

// ───────────────────────────────────────────────────────────────────────────

describe('PID utilities', () => {
  it('write → read round-trips', () => {
    writePid(12345, { home })
    expect(readPid({ home })).toBe(12345)
  })

  it('readPid returns null when the file is absent', () => {
    expect(readPid({ home })).toBeNull()
  })

  it('clearPid removes the file (idempotent on missing)', () => {
    writePid(42, { home })
    clearPid({ home })
    expect(readPid({ home })).toBeNull()
    // Second call is a no-op.
    clearPid({ home })
  })

  it('isAlive returns true for the current process and false for a sentinel pid', () => {
    expect(isAlive(process.pid)).toBe(true)
    // PID 0 is invalid input; PID 1 may exist (init) but we'll get EPERM
    // and that's correctly reported as "not ours" → false. Use a far-fetched
    // pid that's almost certainly not allocated.
    expect(isAlive(2 ** 22)).toBe(false)
    expect(isAlive(0)).toBe(false)
    expect(isAlive(-1)).toBe(false)
  })

  it('readPid ignores garbage content', () => {
    const paths = resolvePaths({ home })
    mkdirSync(paths.dataDir, { recursive: true })
    writeFileSync(paths.pidPath, 'not-a-number\n', 'utf-8')
    expect(readPid({ home })).toBeNull()
  })
})

// ───────────────────────────────────────────────────────────────────────────

describe('runStatus', () => {
  it('reports server-down + missing-token + no-hooks before init', async () => {
    const report = await runStatus({ home, origin: 'http://127.0.0.1:65535' })
    expect(report.serverUp).toBe(false)
    expect(report.authTokenPresent).toBe(false)
    expect(report.hooks).toEqual([])
    expect(report.warnings.some((w) => /server unreachable/i.test(w))).toBe(true)
  })

  it('reports auth-token-present + hooks-installed after `ccm init`', async () => {
    await runInit({ home })
    const report = await runStatus({ home, origin: 'http://127.0.0.1:65535' })
    expect(report.authTokenPresent).toBe(true)
    expect(report.hooks).toHaveLength(1)
    expect(report.hooks[0]?.scope).toBe('user')
    expect(report.hooks[0]?.count).toBeGreaterThan(0)
    // Server is intentionally unreachable in this test — verifies probe is
    // graceful (no throw, just a warning).
    expect(report.serverUp).toBe(false)
  })

  it('flags a stale PID file as a warning (process gone)', async () => {
    await runInit({ home })
    writePid(2 ** 22, { home }) // implausible PID
    const report = await runStatus({ home, origin: 'http://127.0.0.1:65535' })
    expect(report.warnings.some((w) => /stale PID/i.test(w))).toBe(true)
  })
})

// ───────────────────────────────────────────────────────────────────────────

describe('log tail', () => {
  it('listLogFiles returns server-YYYY-MM-DD.log entries sorted chronologically', () => {
    const paths = resolvePaths({ home })
    const logsDir = join(paths.dataDir, 'logs')
    mkdirSync(logsDir, { recursive: true })
    writeFileSync(join(logsDir, 'server-2026-01-01.log'), '', 'utf-8')
    writeFileSync(join(logsDir, 'server-2026-01-15.log'), '', 'utf-8')
    writeFileSync(join(logsDir, 'unrelated.log'), '', 'utf-8')
    expect(listLogFiles(logsDir)).toEqual(['server-2026-01-01.log', 'server-2026-01-15.log'])
  })

  it('tailLogs returns last N lines spanning rotated files (chronological)', () => {
    const paths = resolvePaths({ home })
    const logsDir = join(paths.dataDir, 'logs')
    mkdirSync(logsDir, { recursive: true })
    const day1 = ['{"level":30,"time":"d1-a","msg":"a"}', '{"level":30,"time":"d1-b","msg":"b"}']
    const day2 = ['{"level":30,"time":"d2-a","msg":"c"}', '{"level":30,"time":"d2-b","msg":"d"}']
    writeFileSync(join(logsDir, 'server-2026-01-01.log'), day1.join('\n') + '\n', 'utf-8')
    writeFileSync(join(logsDir, 'server-2026-01-02.log'), day2.join('\n') + '\n', 'utf-8')
    const result = tailLogs({ logsDir, tail: 3, errorOnly: false, json: true })
    expect(result.lines.map((l) => l.trim())).toEqual([day1[1], day2[0], day2[1]])
  })

  it('tailLogs --error filters to pino level >= 50', () => {
    const paths = resolvePaths({ home })
    const logsDir = join(paths.dataDir, 'logs')
    mkdirSync(logsDir, { recursive: true })
    const lines = [
      '{"level":30,"msg":"info"}',
      '{"level":40,"msg":"warn"}',
      '{"level":50,"msg":"error"}',
      '{"level":60,"msg":"fatal"}',
    ]
    writeFileSync(join(logsDir, 'server-2026-01-01.log'), lines.join('\n') + '\n', 'utf-8')
    const result = tailLogs({ logsDir, tail: 100, errorOnly: true, json: true })
    expect(result.lines).toHaveLength(2)
    expect(result.lines.every((l) => /"level":(5|6)\d/.test(l))).toBe(true)
  })

  it('tailLogs returns empty result when the logs dir is missing (no error)', () => {
    const result = tailLogs({
      logsDir: join(home, 'never-existed'),
      tail: 100,
      errorOnly: false,
      json: false,
    })
    expect(result.lines).toEqual([])
    expect(result.filesRead).toEqual([])
  })

  it('runLogs writes the tailed lines to the supplied stream', async () => {
    const paths = resolvePaths({ home })
    const logsDir = join(paths.dataDir, 'logs')
    mkdirSync(logsDir, { recursive: true })
    const line = '{"level":30,"time":1,"msg":"hi"}'
    writeFileSync(join(logsDir, 'server-2026-01-01.log'), line + '\n', 'utf-8')

    const chunks: string[] = []
    const out = {
      write: (chunk: string) => {
        chunks.push(chunk)
        return true
      },
      // Stub the rest of WritableStream's surface; runLogs only uses .write.
    } as unknown as NodeJS.WritableStream

    const result = await runLogs({ home, json: true, tail: 10 }, out)
    expect(result.linesPrinted).toBe(1)
    expect(chunks.join('')).toContain('"msg":"hi"')
  })
})
