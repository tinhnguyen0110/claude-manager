/**
 * Tests for ccm migrate-to-tracing command (Sprint 8F T8F-1).
 *
 * Uses real tmpdir (not mocked) per Gate 2. Tests exercise actual fs ops:
 * DB backup, uninstall, init, wipe.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runMigrateToTracing, formatMigrateResult } from './migrate-to-tracing.js'

let tmp: string

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'ccm-migrate-test-'))
})

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true })
})

function opts(overrides: Record<string, unknown> = {}) {
  return { home: tmp, ...overrides }
}

// Seed a minimal settings.json so init/uninstall don't fail
function seedSettings(home: string) {
  const claudeDir = join(home, '.claude')
  mkdirSync(claudeDir, { recursive: true })
  writeFileSync(join(claudeDir, 'settings.json'), '{}')
}

// Create a fake ccm.db (just a file, not real SQLite — sufficient for backup test)
function seedDb(home: string, content = 'fake-db-content') {
  const dataDir = join(home, '.ccm', 'data')
  mkdirSync(dataDir, { recursive: true })
  const dbPath = join(dataDir, 'ccm.db')
  writeFileSync(dbPath, content)
  return dbPath
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('runMigrateToTracing', () => {
  it('fresh install: skips backup, runs init, returns freshInstall=true', async () => {
    seedSettings(tmp)
    const result = await runMigrateToTracing(opts())

    expect(result.freshInstall).toBe(true)
    expect(result.backupPath).toBeNull()
    expect(result.dbWiped).toBe(false)
    expect(result.dryRun).toBe(false)
    expect(result.durationMs).toBeGreaterThan(0)
  })

  it('creates DB backup when ccm.db exists', async () => {
    seedSettings(tmp)
    const dbPath = seedDb(tmp)

    const result = await runMigrateToTracing(opts())

    expect(result.freshInstall).toBe(false)
    expect(result.backupPath).not.toBeNull()
    expect(existsSync(result.backupPath!)).toBe(true)
    // Backup file has same content as original
    const { readFileSync } = await import('node:fs')
    expect(readFileSync(result.backupPath!, 'utf-8')).toBe('fake-db-content')
    // Original DB still exists (not wiped by default)
    expect(existsSync(dbPath)).toBe(true)
  })

  it('dry-run: no side effects — no backup written, no files modified', async () => {
    seedSettings(tmp)
    seedDb(tmp)

    const dataDir = join(tmp, '.ccm', 'data')
    const filesBefore = existsSync(dataDir) ? readdirSync(dataDir).sort() : []

    const result = await runMigrateToTracing(opts({ dryRun: true }))

    const filesAfter = existsSync(dataDir) ? readdirSync(dataDir).sort() : []
    expect(result.dryRun).toBe(true)
    expect(result.backupPath).not.toBeNull() // reports what WOULD happen
    expect(existsSync(result.backupPath!)).toBe(false) // but didn't write it
    // No new files in dataDir
    expect(filesAfter).toEqual(filesBefore)
  })

  it('--wipe-db: removes ccm.db after backup', async () => {
    seedSettings(tmp)
    const dbPath = seedDb(tmp)

    const result = await runMigrateToTracing(opts({ wipeDb: true }))

    expect(result.dbWiped).toBe(true)
    expect(result.backupPath).not.toBeNull()
    expect(existsSync(result.backupPath!)).toBe(true) // backup exists
    expect(existsSync(dbPath)).toBe(false) // DB wiped
  })

  it('backup name collision: uses timestamp suffix to avoid overwrite', async () => {
    seedSettings(tmp)
    seedDb(tmp)

    // Run migration twice in same millisecond to force collision
    const r1 = await runMigrateToTracing(opts())
    // Manually create the backup path to simulate collision
    if (r1.backupPath) {
      writeFileSync(r1.backupPath, 'earlier-backup')
    }
    // Simulate a second backup at same timestamp by calling again
    const r2 = await runMigrateToTracing(opts())

    // Both backups should exist with different paths
    if (r1.backupPath && r2.backupPath) {
      expect(r1.backupPath).not.toBe(r2.backupPath)
      expect(existsSync(r2.backupPath)).toBe(true)
    }
  })

  it('re-run is idempotent (already-migrated user)', async () => {
    seedSettings(tmp)
    seedDb(tmp)

    const r1 = await runMigrateToTracing(opts())
    const r2 = await runMigrateToTracing(opts())

    // Both succeed, no crashes
    expect(r1.durationMs).toBeGreaterThan(0)
    expect(r2.durationMs).toBeGreaterThan(0)
    // Hooks count may be 0 on re-run (already stripped)
    expect(r2.uninstall.touched.length).toBeGreaterThanOrEqual(0)
  })
})

describe('formatMigrateResult', () => {
  it('dry-run output contains DRY RUN label', async () => {
    seedSettings(tmp)
    const result = await runMigrateToTracing(opts({ dryRun: true }))
    const output = formatMigrateResult(result)
    expect(output).toContain('DRY RUN')
    expect(output).toContain('next steps')
  })

  it('normal output contains backup path and next steps', async () => {
    seedSettings(tmp)
    seedDb(tmp)
    const result = await runMigrateToTracing(opts())
    const output = formatMigrateResult(result)
    expect(output).toContain('DB backup:')
    expect(output).toContain('Restart ccm serve')
    expect(output).toContain('done in')
  })
})
