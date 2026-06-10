// `ccm destroy` — Sprint 5 / T28.
//
// Nuclear option: runs uninstall (clean settings.json), then `rm -rf
// ~/.ccm/`. Refuses to proceed without one of:
//   • typed confirmation: read a line from stdin that equals exactly
//     `destroy ccm` (no whitespace tolerance).
//   • `--yes` flag — STILL prints a warning + 3-second sleep when stdout is
//     a TTY. CI / scripts (`!isTTY`) skip the sleep.
//
// Pre-destroy summary shows session / plan / backup counts so the user
// understands what they're about to lose.

import { existsSync, rmSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { runUninstall, type UninstallOpts, type UninstallResult } from './uninstall.js'
import { resolvePaths, type PathOverrides } from '../lib/paths.js'

export interface DestroyOpts extends PathOverrides {
  yes?: boolean
  /** Override stdin (test isolation). Defaults to `process.stdin`. */
  stdin?: NodeJS.ReadableStream
  /** Override stdout (for confirmation print + sleep). Defaults to `process.stdout`. */
  stdout?: NodeJS.WritableStream
  /** Force isTTY detection (test isolation). When undefined, reads `stdout.isTTY`. */
  isTTY?: boolean
  /** Skip the 3-second sleep entirely. Tests pass true. */
  skipSleep?: boolean
}

export interface DestroyPreSummary {
  sessions: number
  plans: number
  backups: number
  pluginFiles: number
}

export interface DestroyResult {
  uninstall: UninstallResult
  summary: DestroyPreSummary
  removedRoot: string
  cancelled?: 'no_confirm'
}

const TYPED_CONFIRM = 'destroy ccm'
const SLEEP_MS = 3_000

export async function runDestroy(opts: DestroyOpts = {}): Promise<DestroyResult> {
  const paths = resolvePaths(opts)
  const stdout = opts.stdout ?? process.stdout
  const isTTY = opts.isTTY ?? Boolean((stdout as { isTTY?: boolean }).isTTY)

  const summary = await computePreSummary(paths)

  // Step 1: confirmation gate.
  if (!opts.yes) {
    const got = await readConfirmLine(opts)
    if (got !== TYPED_CONFIRM) {
      stdout.write(`ccm destroy: confirmation did not match '${TYPED_CONFIRM}'. Aborted.\n`)
      return {
        uninstall: { touched: [], errors: [], removedScripts: [] },
        summary,
        removedRoot: '',
        cancelled: 'no_confirm',
      }
    }
  } else if (isTTY && !opts.skipSleep) {
    // `--yes` in TTY → still warn + sleep so an accidental key sequence
    // can't nuke a user's CCM install in zero time.
    stdout.write(
      `ccm destroy --yes: removing ~/.ccm in ${SLEEP_MS / 1000} seconds (Ctrl-C to abort)…\n`,
    )
    await new Promise((r) => setTimeout(r, SLEEP_MS))
  }

  // Step 2: gentle uninstall first — leaves settings.json valid even if
  // the rm step later fails.
  const uninstallOpts: UninstallOpts = {}
  if (opts.home !== undefined) uninstallOpts.home = opts.home
  if (opts.dataDir !== undefined) uninstallOpts.dataDir = opts.dataDir
  if (opts.claudeDir !== undefined) uninstallOpts.claudeDir = opts.claudeDir
  const uninstall = await runUninstall(uninstallOpts)

  // Step 3: rm -rf ~/.ccm/. Path is constrained — we never accept an
  // arbitrary path from the caller, so we can't escape into the user's
  // homedir.
  if (existsSync(paths.ccmRoot)) {
    rmSync(paths.ccmRoot, { recursive: true, force: true })
  }

  return { uninstall, summary, removedRoot: paths.ccmRoot }
}

// ─── helpers ───────────────────────────────────────────────────────────────

async function computePreSummary(
  paths: ReturnType<typeof resolvePaths>,
): Promise<DestroyPreSummary> {
  let sessions = 0
  let plans = 0
  let backups = 0
  let pluginFiles = 0

  // DB counts via bun:sqlite. Use a read-only connection so we never
  // accidentally migrate a corrupt DB. The import is dynamic + gated on the
  // file's existence so vitest (Node pool) can load the rest of this module
  // without trying to resolve `bun:sqlite`.
  const dbPath = join(paths.dataDir, 'ccm.db')
  if (existsSync(dbPath)) {
    try {
      const { Database } = (await import('bun:sqlite')) as {
        Database: new (
          path: string,
          opts?: { readonly?: boolean },
        ) => {
          query: (sql: string) => { get: () => unknown }
          close: () => void
        }
      }
      const db = new Database(dbPath, { readonly: true })
      try {
        sessions = countOrZero(db, 'SELECT count(*) AS c FROM sessions')
        plans = countOrZero(db, 'SELECT count(*) AS c FROM plans')
      } finally {
        db.close()
      }
    } catch {
      /* DB unreadable / not migrated yet — leave counts at 0 */
    }
  }

  // Backup count — `~/.claude/.settings-backups/` per writer convention.
  const backupDir = join(paths.claudeDir, '.settings-backups')
  if (existsSync(backupDir)) {
    try {
      backups = readdirSync(backupDir).filter((n) => n.endsWith('.json')).length
    } catch {
      /* unreadable */
    }
  }

  if (existsSync(paths.pluginDir)) {
    pluginFiles = countFilesRecursive(paths.pluginDir)
  }

  return { sessions, plans, backups, pluginFiles }
}

interface MinimalDb {
  query: (sql: string) => { get: () => unknown }
}
function countOrZero(db: MinimalDb, sql: string): number {
  try {
    const row = db.query(sql).get() as { c: number | bigint } | null
    if (row === null) return 0
    return typeof row.c === 'bigint' ? Number(row.c) : row.c
  } catch {
    return 0
  }
}

function countFilesRecursive(dir: string): number {
  let count = 0
  let entries: import('node:fs').Dirent[]
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      count += countFilesRecursive(path)
    } else if (entry.isFile()) {
      count += 1
    } else {
      try {
        if (statSync(path).isFile()) count += 1
      } catch {
        /* ignore */
      }
    }
  }
  return count
}

function readConfirmLine(opts: DestroyOpts): Promise<string> {
  const stdin = opts.stdin ?? process.stdin
  return new Promise((resolve) => {
    let buf = ''
    const onData = (chunk: Buffer | string) => {
      buf += typeof chunk === 'string' ? chunk : chunk.toString('utf-8')
      // Honour the dispatch's "no whitespace tolerance" rule by NOT
      // trimming until we've seen a newline; THEN strip exactly one
      // trailing newline (added by the user's enter press).
      const newlineIdx = buf.indexOf('\n')
      if (newlineIdx === -1) return
      const line = buf.slice(0, newlineIdx)
      // Don't trim — match exactly. Carriage return on Windows is
      // intentionally allowed (terminals add it).
      const normalised = line.replace(/\r$/, '')
      cleanup()
      resolve(normalised)
    }
    const onEnd = () => {
      cleanup()
      resolve(buf.replace(/\r?\n$/, ''))
    }
    const cleanup = (): void => {
      stdin.off('data', onData)
      stdin.off('end', onEnd)
    }
    stdin.on('data', onData)
    stdin.once('end', onEnd)
  })
}
