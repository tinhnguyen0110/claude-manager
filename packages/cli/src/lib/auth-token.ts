// Auth token — Sprint 5 / T26.
//
// Stored at `~/.ccm/data/auth-token` with mode 0600. Generated once on first
// `ccm init` and never rotated by `ccm init` — rotation would invalidate
// running sessions. The CLI's other commands read this file when speaking
// to the server (Sprint 5 commands send `Authorization: Bearer <token>`).
//
// Read APIs return `null` when the token is missing rather than throwing —
// commands that need a token decide how to handle absence (e.g. `status`
// surfaces a clear "run `ccm init`" message).

import { chmodSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { resolvePaths, type PathOverrides } from './paths.js'

const TOKEN_MODE = 0o600

/**
 * Read the auth token. Returns `null` if the file does not exist.
 * Side-effect: when the file does exist with looser permissions, we tighten
 * to 0600 so a re-run of `ccm init` self-heals a permissive token.
 */
export function loadAuthToken(opts: PathOverrides = {}): string | null {
  const paths = resolvePaths(opts)
  let raw: string
  try {
    raw = readFileSync(paths.authTokenPath, 'utf-8')
  } catch (err) {
    if (isNotFound(err)) return null
    throw err
  }
  // Self-heal mode bits — we want the token at 0600 even if a previous
  // version of CCM left it world-readable.
  try {
    const st = statSync(paths.authTokenPath)
    if ((st.mode & 0o777) !== TOKEN_MODE) {
      chmodSync(paths.authTokenPath, TOKEN_MODE)
    }
  } catch {
    /* mode tightening is best-effort */
  }
  const token = raw.trim()
  return token.length > 0 ? token : null
}

/**
 * Ensure an auth token exists. If one is already on disk, return it as-is
 * (and tighten permissions). Otherwise generate a UUID, write with mode
 * 0600, and return.
 *
 * Idempotent — calling 5× yields the same token. Mandatory per the
 * dispatch's "DON'T regenerate" rule.
 */
export function ensureAuthToken(opts: PathOverrides = {}): string {
  const existing = loadAuthToken(opts)
  if (existing !== null) return existing

  const paths = resolvePaths(opts)
  mkdirSync(dirname(paths.authTokenPath), { recursive: true, mode: 0o700 })
  const token = crypto.randomUUID()
  writeFileSync(paths.authTokenPath, `${token}\n`, { encoding: 'utf-8', mode: TOKEN_MODE })
  // Belt-and-braces: writeFile honours `mode` only on file creation, so
  // chmod to be defensive against umask interactions.
  chmodSync(paths.authTokenPath, TOKEN_MODE)
  return token
}

function isNotFound(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: unknown }).code === 'ENOENT'
  )
}
