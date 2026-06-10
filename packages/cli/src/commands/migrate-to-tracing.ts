/**
 * `ccm migrate-to-tracing` — Sprint 8F / T8F-1.
 *
 * Migrates a v0.1.x installation to v0.2.0 JSONL-canonical tracing.
 *
 * What this does (idempotent):
 *   1. Backup current DB (if present)
 *   2. Report pre-migration state
 *   3. Run uninstall to strip legacy hook entries from settings.json
 *   4. Run init to install SessionStart-only hook + auth token + plugin
 *   5. Optionally wipe DB (--wipe-db) so cold-start replay starts fresh
 *   6. Print next-step instructions
 *
 * Note on DB backup race: `ccm serve` may be writing to ccm.db while we
 * copy it. SQLite WAL mode means the copy may miss in-flight transactions.
 * This is acceptable for a migration backup (user is about to wipe anyway
 * if --wipe-db) and noted in the output. For a pristine backup, stop
 * `ccm serve` first.
 */

import { existsSync, copyFileSync, rmSync, statSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInit, type InitResult } from './init.js'
import { runUninstall, type UninstallResult } from './uninstall.js'
import { resolvePaths, type PathOverrides } from '../lib/paths.js'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface MigrateToTracingOpts extends PathOverrides {
  /** Wipe ccm.db after backup so cold-start replay starts fresh. */
  wipeDb?: boolean
  /** Keep legacy hook-derived rows (default — opposite of wipeDb). */
  keepLegacy?: boolean
  /** Show what would happen without doing it. */
  dryRun?: boolean
  /** Skip confirmation prompts. */
  yes?: boolean
}

export interface PreStateCounts {
  sessions: number
  events: number
  tasks: number
  toolCalls: number
  fileCursors: number
}

export interface MigrateResult {
  dryRun: boolean
  freshInstall: boolean
  backupPath: string | null
  preState: PreStateCounts
  uninstall: UninstallResult
  init: InitResult
  dbWiped: boolean
  durationMs: number
}

// ─── DB state helpers ─────────────────────────────────────────────────────────

/** Count rows from a SQLite table via raw query (no Drizzle dependency in CLI). */
function countTable(dbPath: string, table: string): number {
  try {
    const { Database } = require('bun:sqlite') as typeof import('bun:sqlite')
    const db = new Database(dbPath, { readonly: true })
    const row = db.query(`SELECT count(*) as c FROM ${table}`).get() as { c: number } | null
    db.close()
    return row?.c ?? 0
  } catch {
    return 0
  }
}

function getPreState(dbPath: string): PreStateCounts {
  if (!existsSync(dbPath)) {
    return { sessions: 0, events: 0, tasks: 0, toolCalls: 0, fileCursors: 0 }
  }
  return {
    sessions: countTable(dbPath, 'sessions'),
    events: countTable(dbPath, 'events'),
    tasks: countTable(dbPath, 'tasks'),
    toolCalls: countTable(dbPath, 'tool_calls'),
    fileCursors: countTable(dbPath, 'file_cursors'),
  }
}

// ─── Backup ───────────────────────────────────────────────────────────────────

function backupDb(dbPath: string, dataDir: string, dryRun: boolean): string | null {
  if (!existsSync(dbPath)) return null

  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 23)
  let backupPath = join(dataDir, `ccm.db.bak.${ts}`)

  // Handle name collision (same millisecond) with a suffix
  let suffix = 0
  while (existsSync(backupPath)) {
    suffix++
    backupPath = join(dataDir, `ccm.db.bak.${ts}-${suffix}`)
  }

  if (!dryRun) {
    copyFileSync(dbPath, backupPath)
  }
  return backupPath
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export async function runMigrateToTracing(opts: MigrateToTracingOpts = {}): Promise<MigrateResult> {
  const startMs = Date.now()
  const paths = resolvePaths(opts)
  const dbPath = join(paths.dataDir, 'ccm.db')
  const dryRun = opts.dryRun ?? false
  const wipeDb = opts.wipeDb ?? false
  const freshInstall = !existsSync(dbPath)

  // 1. Backup DB (if present)
  const backupPath = freshInstall ? null : backupDb(dbPath, paths.dataDir, dryRun)

  // 2. Pre-state
  const preState = getPreState(dbPath)

  // 3. Uninstall legacy hooks
  // runUninstall strips all __ccm-marked hook entries including legacy 9-event set
  const uninstallOpts: Parameters<typeof runUninstall>[0] = {}
  if (opts.home !== undefined) uninstallOpts.home = opts.home
  if (opts.dataDir !== undefined) uninstallOpts.dataDir = opts.dataDir
  if (opts.claudeDir !== undefined) uninstallOpts.claudeDir = opts.claudeDir

  let uninstall: UninstallResult
  if (dryRun) {
    uninstall = { touched: [], errors: [], removedScripts: [] }
  } else {
    uninstall = await runUninstall(uninstallOpts)
    if (uninstall.errors.length > 0) {
      throw new Error(
        `uninstall failed: ${uninstall.errors.map((e) => `${e.path}: ${e.reason}`).join(', ')}`,
      )
    }
  }

  // 4. Re-init with SessionStart-only hooks
  const initOpts: Parameters<typeof runInit>[0] = {}
  if (opts.home !== undefined) initOpts.home = opts.home
  if (opts.dataDir !== undefined) initOpts.dataDir = opts.dataDir
  if (opts.claudeDir !== undefined) initOpts.claudeDir = opts.claudeDir

  let init: InitResult
  if (dryRun) {
    // Dry-run: produce a fake result without writing anything
    init = {
      dataDir: paths.dataDir,
      authToken: '(dry-run)',
      scopesTouched: [],
      hookScriptPaths: [],
      plugin: { pluginDir: paths.ccmRoot, filesCreated: [], filesPreserved: [] },
      firstRun: freshInstall,
    }
  } else {
    init = await runInit(initOpts)
  }

  // 5. Wipe DB if requested
  let dbWiped = false
  if (wipeDb && !freshInstall && !dryRun) {
    rmSync(dbPath, { force: true })
    // Also remove WAL/SHM files if present
    for (const ext of ['-wal', '-shm']) {
      const sidecar = dbPath + ext
      if (existsSync(sidecar)) rmSync(sidecar, { force: true })
    }
    dbWiped = true
  }

  return {
    dryRun,
    freshInstall,
    backupPath,
    preState,
    uninstall,
    init,
    dbWiped,
    durationMs: Date.now() - startMs,
  }
}

// ─── Output formatter ─────────────────────────────────────────────────────────

export function formatMigrateResult(result: MigrateResult): string {
  const lines: string[] = []

  if (result.dryRun) {
    lines.push('ccm migrate-to-tracing: DRY RUN — no changes written')
    lines.push('')
  }

  if (result.freshInstall) {
    lines.push('fresh install detected — no DB backup needed')
  } else {
    lines.push(`DB backup: ${result.backupPath ?? '(skipped)'}`)
    lines.push(`  (NOTE: stop ccm serve before migrating for a consistent backup)`)
  }

  lines.push('')
  lines.push('pre-migration state:')
  lines.push(`  sessions:    ${result.preState.sessions}`)
  lines.push(`  events:      ${result.preState.events}`)
  lines.push(`  tasks:       ${result.preState.tasks}`)
  lines.push(`  tool_calls:  ${result.preState.toolCalls}`)
  lines.push(`  file_cursors: ${result.preState.fileCursors}`)

  lines.push('')
  const hooksRemoved = result.uninstall.touched.reduce((n, t) => n + t.removedHooks, 0)
  lines.push(`uninstall: ${hooksRemoved} legacy hook(s) removed`)
  lines.push(`init: SessionStart hook installed, auth token set`)

  if (result.dbWiped) {
    lines.push('DB wiped — cold-start replay will populate from JSONL on next ccm serve')
  } else if (!result.freshInstall) {
    lines.push('legacy DB rows preserved (hook-derived rows have NULL source_jsonl_path)')
  }

  lines.push('')
  lines.push(`done in ${result.durationMs}ms`)
  lines.push('')
  lines.push('next steps:')
  lines.push('  1. Restart ccm serve (triggers cold-start JSONL replay)')
  lines.push('  2. ccm status — verify server up + tracing active')
  lines.push('')

  return lines.join('\n')
}
