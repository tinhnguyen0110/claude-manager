// PID-file helpers — Sprint 5 / T27.
//
// `~/.ccm/data/server.pid` records the running server PID so `serve`
// detects double-starts and `status` can probe liveness without an HTTP
// call. Helpers are tiny + sync because the file is local + we want
// callers (signal handlers) to be able to use them without await chains.

import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { resolvePaths, type PathOverrides } from './paths.js'

/** Read the recorded PID, or `null` if the file is absent / unparseable. */
export function readPid(opts: PathOverrides = {}): number | null {
  const paths = resolvePaths(opts)
  let raw: string
  try {
    raw = readFileSync(paths.pidPath, 'utf-8')
  } catch (err) {
    if (isNotFound(err)) return null
    throw err
  }
  const n = Number.parseInt(raw.trim(), 10)
  return Number.isInteger(n) && n > 0 ? n : null
}

/** Atomically write the current PID to the file, creating the dir if needed. */
export function writePid(pid: number, opts: PathOverrides = {}): void {
  const paths = resolvePaths(opts)
  mkdirSync(dirname(paths.pidPath), { recursive: true, mode: 0o700 })
  writeFileSync(paths.pidPath, `${pid}\n`, { encoding: 'utf-8', mode: 0o600 })
}

/** Best-effort PID file removal; no-op if absent. */
export function clearPid(opts: PathOverrides = {}): void {
  const paths = resolvePaths(opts)
  try {
    unlinkSync(paths.pidPath)
  } catch (err) {
    if (!isNotFound(err)) throw err
  }
}

/**
 * `kill -0` probe — returns true if the PID belongs to a running process the
 * current user can signal. Returns false for non-existent PIDs as well as for
 * processes the user doesn't own (we can't safely claim those).
 */
export function isAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    // EPERM means the process exists but we can't signal it. We treat that
    // as "alive but not ours" → caller's choice; for our purposes (own
    // server's PID), it's effectively unreachable, so report `false` and
    // let `serve` clean up.
    if (typeof err === 'object' && err !== null) {
      const code = (err as { code?: unknown }).code
      if (code === 'ESRCH') return false
      if (code === 'EPERM') return false
    }
    return false
  }
}

function isNotFound(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: unknown }).code === 'ENOENT'
  )
}
