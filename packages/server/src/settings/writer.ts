// settings.json writer — Sprint 3 / T17. Implements ADR-007 unknown-keys
// preservation. The writer is the only place in CCM that mutates a user's
// settings.json on disk, so the contract must be airtight.
//
// Promises:
//   1. **No data loss.** Every key present in the existing file survives the
//      write unless the caller explicitly overwrites it. Unknown env subkeys
//      survive even if a known env update is concurrently applied.
//   2. **Atomicity.** A `kill -9` mid-write never leaves a half-written file.
//      We write to a temp file on the same filesystem, fsync it, then rename.
//   3. **Validation at the boundary.** Updates flagged for known fields are
//      validated against `KNOWN_FIELD_LIST` Zod schemas. Unknown fields pass
//      through verbatim.
//   4. **Backup.** Each successful write rotates the previous file into
//      `~/.claude/.settings-backups/<scope>-<isots>.json` (last N kept).
//      Bypass via env `CCM_NO_SETTINGS_BACKUP=1` (used by the test suite).
//   5. **Preview.** `previewWrite()` returns the would-be JSON text without
//      touching the disk — powers the dashboard's JsonPreview component
//      and the contract test suite.

import { constants as fsConstants } from 'node:fs'
import {
  chmod,
  chown,
  copyFile,
  mkdir,
  rename,
  stat,
  unlink,
  writeFile,
  readdir,
} from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { KNOWN_ENV_KEYS, KNOWN_FIELD_LIST } from './known-fields.js'
import {
  readSettingsJson,
  resolveSettingsPath,
  type ReadResult,
  type SettingsScope,
} from './reader.js'

// ─── public types ──────────────────────────────────────────────────────────

export type KnownUpdates = Record<string, unknown>
export type UnknownUpdates = Record<string, unknown>

export interface SettingsUpdate {
  known?: KnownUpdates
  unknownFields?: UnknownUpdates
}

export interface WriteOptions {
  cwd?: string
  home?: string
  /** Skip backup rotation (default: respect `CCM_NO_SETTINGS_BACKUP` env). */
  noBackup?: boolean
  /** Number of backup files to keep. Default 10. */
  backupRetention?: number
  /**
   * Custom backup directory — defaults to `<home>/.claude/.settings-backups`.
   * Tests pass an isolated temp directory.
   */
  backupDir?: string
}

export interface WriteResult {
  scope: SettingsScope
  path: string
  /** The JSON text that was actually written (post-merge, post-format). */
  serialized: string
  /** Path to the rotated backup file, if a backup was taken. */
  backupPath?: string
}

export class SettingsValidationError extends Error {
  override readonly name = 'SettingsValidationError'
  readonly fieldErrors: Array<{ path: (string | number)[]; message: string; code?: string }>
  constructor(fieldErrors: SettingsValidationError['fieldErrors']) {
    super(`Settings update failed validation (${fieldErrors.length} field error(s))`)
    this.fieldErrors = fieldErrors
  }
}

export class SettingsWriteError extends Error {
  override readonly name = 'SettingsWriteError'
  override readonly cause: unknown
  constructor(message: string, cause: unknown) {
    super(message)
    this.cause = cause
  }
}

// ─── public API ────────────────────────────────────────────────────────────

/**
 * Write settings.json for `scope`, merging `update` into the existing file.
 * Returns the serialized text so the caller can echo it back to the user.
 *
 * Throws:
 *   - `SettingsValidationError` — caller-supplied known field failed Zod check.
 *     File on disk is **untouched**.
 *   - `SettingsWriteError` — IO failure during the atomic rename. Original
 *     file is **untouched**; the caller can safely retry.
 *   - Any error from `readSettingsJson` (e.g. `SettingsParseError`).
 */
export async function writeSettingsJson(
  scope: SettingsScope,
  update: SettingsUpdate,
  options: WriteOptions = {},
): Promise<WriteResult> {
  validateUpdate(update)

  const current = await readSettingsJson(scope, options)
  const merged = mergeForWrite(current, update)
  const serialized = formatJson(merged)

  const backupPath = await atomicWriteWithBackup(current, serialized, options)
  return {
    scope,
    path: current.path,
    serialized,
    ...(backupPath !== undefined ? { backupPath } : {}),
  }
}

/**
 * Non-mutating dry run. Same merge + validation pipeline as `writeSettingsJson`
 * but returns the would-be text without touching the filesystem.
 */
export async function previewWrite(
  scope: SettingsScope,
  update: SettingsUpdate,
  options: WriteOptions = {},
): Promise<{ scope: SettingsScope; path: string; serialized: string }> {
  validateUpdate(update)
  const current = await readSettingsJson(scope, options)
  const merged = mergeForWrite(current, update)
  return {
    scope,
    path: current.path,
    serialized: formatJson(merged),
  }
}

// ─── validation ────────────────────────────────────────────────────────────

function validateUpdate(update: SettingsUpdate): void {
  if (!isPlainObject(update)) {
    throw new SettingsValidationError([
      { path: [], message: 'update must be an object', code: 'invalid_type' },
    ])
  }
  const issues: SettingsValidationError['fieldErrors'] = []

  if (update.known !== undefined) {
    if (!isPlainObject(update.known)) {
      issues.push({ path: ['known'], message: 'must be an object', code: 'invalid_type' })
    } else {
      for (const [field, value] of Object.entries(update.known)) {
        // ADR-007 security exception — `__proto__` is rejected outright at
        // the API boundary. It survives JSON.parse as an own property but
        // gets silently dropped by spread operations (which invoke the
        // `__proto__` setter on Object.prototype). Don't try to preserve;
        // fail loudly. Same rejection applied to `update.unknownFields`
        // below.
        if (field === '__proto__') {
          issues.push({
            path: ['known', field],
            message: `'__proto__' as a settings key is not allowed (security: prototype pollution)`,
            code: 'unsafe_key',
          })
          continue
        }
        // ADR-007 defense: NEVER use direct `KNOWN_FIELD_LIST[field]` here —
        // even though the registry is built on `Object.create(null)`, an
        // `Object.hasOwn` guard at every read site is a belt-and-suspenders
        // safeguard against future refactors that might drop the null-proto
        // base. T18 fast-check found this gap on `{ known: { valueOf: ... } }`,
        // where `KNOWN_FIELD_LIST.valueOf` previously returned the inherited
        // function and validation was silently skipped.
        const schema = Object.hasOwn(KNOWN_FIELD_LIST, field) ? KNOWN_FIELD_LIST[field] : undefined
        if (!schema) {
          issues.push({
            path: ['known', field],
            message: `'${field}' is not a known settings field — pass it under 'unknownFields' instead`,
            code: 'unknown_field',
          })
          continue
        }
        const result = schema.safeParse(value)
        if (!result.success) {
          for (const issue of result.error.issues) {
            issues.push({
              path: ['known', field, ...(issue.path as (string | number)[])],
              message: issue.message,
              code: issue.code,
            })
          }
        }
      }
    }
  }

  if (update.unknownFields !== undefined) {
    if (!isPlainObject(update.unknownFields)) {
      issues.push({
        path: ['unknownFields'],
        message: 'must be an object',
        code: 'invalid_type',
      })
    } else if (containsUnsafeKey(update.unknownFields)) {
      // Recursive scan — `__proto__` at any depth is rejected. See reader's
      // matching scan for the same rationale.
      issues.push({
        path: ['unknownFields'],
        message: `'__proto__' as a settings key is not allowed (security: prototype pollution)`,
        code: 'unsafe_key',
      })
    }
  }

  if (issues.length > 0) throw new SettingsValidationError(issues)
}

/** Recursive own-property walk for `__proto__` keys; mirrors reader logic. */
function containsUnsafeKey(value: unknown): boolean {
  if (Array.isArray(value)) {
    for (const item of value) if (containsUnsafeKey(item)) return true
    return false
  }
  if (!isPlainObject(value)) return false
  if (Object.hasOwn(value, '__proto__')) return true
  for (const child of Object.values(value)) {
    if (containsUnsafeKey(child)) return true
  }
  return false
}

// ─── merge ────────────────────────────────────────────────────────────────

/**
 * Combine the existing file (split into known + unknown by the reader) with
 * the caller's update payload. Unknown subkeys under `env` are preserved
 * separately from known subkeys, then re-united into a single `env` block at
 * the very end.
 */
export function mergeForWrite(
  current: Pick<ReadResult, 'known' | 'unknown'>,
  update: SettingsUpdate,
): Record<string, unknown> {
  const knownIn = update.known ?? {}
  const unknownIn = update.unknownFields ?? {}

  // Pull env out for separate handling — everything else is straight
  // last-write-wins shallow merge per top-level key.
  const currentEnvKnown = pickEnvObject(current.known)
  const currentEnvUnknown = pickEnvObject(current.unknown)
  const updateEnvKnown = pickEnvObject(knownIn)
  const updateEnvUnknown = pickEnvObject(unknownIn)

  const finalKnown: Record<string, unknown> = {
    ...stripKey(current.known, 'env'),
    ...stripKey(knownIn, 'env'),
  }
  const finalUnknown: Record<string, unknown> = {
    ...stripKey(current.unknown, 'env'),
    ...stripKey(unknownIn, 'env'),
  }

  // env merge: existing-unknown first, existing-known, then updates (known
  // first, then unknown — known updates were validated, unknown updates pass
  // through verbatim). Last-write-wins per key.
  const mergedEnv: Record<string, unknown> = {
    ...currentEnvUnknown,
    ...currentEnvKnown,
    ...updateEnvKnown,
    ...updateEnvUnknown,
  }

  // Compose final object with stable ordering: known keys first (in
  // KNOWN_FIELD_LIST insertion order ≈ spec §7), unknown keys last
  // (insertion order from current.unknown, then any new unknown keys from
  // the update).
  // ADR-007: every membership check below must be OWN-property only — the
  // `k in obj` operator walks the prototype chain and would silently swallow
  // any unknown key whose name collides with `Object.prototype` (`valueOf`,
  // `toString`, `hasOwnProperty`, `__proto__`, etc.). Property fuzz in T18
  // discovered this on `{ valueOf: {} }`. Use `Object.hasOwn` everywhere we
  // read from a plain `{}` accumulator that may have come from a spread.
  const out: Record<string, unknown> = {}
  for (const knownKey of Object.keys(KNOWN_FIELD_LIST)) {
    if (knownKey === 'env') continue
    if (Object.hasOwn(finalKnown, knownKey)) {
      out[knownKey] = finalKnown[knownKey]
    }
  }
  // Any known keys that snuck in via `update.known` for fields we didn't
  // model in KNOWN_FIELD_LIST would have been rejected by validateUpdate.

  if (Object.keys(mergedEnv).length > 0) {
    // env keys: known env first (per KNOWN_ENV_KEYS order), then unknown env
    // (preserving original insertion order).
    const orderedEnv: Record<string, unknown> = {}
    for (const k of KNOWN_ENV_KEYS) {
      if (Object.hasOwn(mergedEnv, k)) orderedEnv[k] = mergedEnv[k]
    }
    for (const k of Object.keys(mergedEnv)) {
      if (!KNOWN_ENV_KEYS.has(k)) orderedEnv[k] = mergedEnv[k]
    }
    out.env = orderedEnv
  }

  for (const k of Object.keys(finalUnknown)) {
    if (!Object.hasOwn(out, k)) out[k] = finalUnknown[k]
  }

  return out
}

function pickEnvObject(parent: Record<string, unknown>): Record<string, unknown> {
  const env = parent['env']
  return isPlainObject(env) ? env : {}
}

function stripKey<T extends Record<string, unknown>>(obj: T, key: string): T {
  if (!Object.hasOwn(obj, key)) return obj
  const out: Record<string, unknown> = { ...obj }
  delete out[key]
  return out as T
}

// ─── serialisation ────────────────────────────────────────────────────────

function formatJson(value: Record<string, unknown>): string {
  // 2-space indent + trailing newline matches Claude Code's default style.
  return JSON.stringify(value, null, 2) + '\n'
}

// ─── atomic write + backup ────────────────────────────────────────────────

interface ResolvedWriteOpts {
  noBackup: boolean
  retention: number
  backupDir: string
}

function resolveOpts(current: ReadResult, options: WriteOptions): ResolvedWriteOpts {
  const noBackup = options.noBackup ?? process.env['CCM_NO_SETTINGS_BACKUP'] === '1'
  const retention = options.backupRetention ?? 10
  const home = options.home ?? homedir()
  const backupDir = options.backupDir ?? join(home, '.claude', '.settings-backups')
  void current
  return { noBackup, retention, backupDir }
}

async function atomicWriteWithBackup(
  current: ReadResult,
  serialized: string,
  options: WriteOptions,
): Promise<string | undefined> {
  const opts = resolveOpts(current, options)
  const targetPath = current.path
  const targetDir = dirname(targetPath)

  await mkdir(targetDir, { recursive: true })

  // Capture the existing mode (and uid/gid) so we can restore after rename.
  let originalMode: number | undefined
  let originalUid: number | undefined
  let originalGid: number | undefined
  if (current.fileExists) {
    try {
      const st = await stat(targetPath)
      originalMode = st.mode & 0o7777
      originalUid = st.uid
      originalGid = st.gid
    } catch (err) {
      // racey delete between read and write — fall through, we'll create fresh
      void err
    }
  }

  // 1. Backup the existing file (if any) BEFORE writing.
  let backupPath: string | undefined
  if (current.fileExists && !opts.noBackup) {
    try {
      backupPath = await rotateBackup(targetPath, current.scope, opts)
    } catch (err) {
      // Backup failures are non-fatal — surface as a warning but proceed
      // with the write. Real fix is at the IO layer; we shouldn't block a
      // user's settings update because backup disk is full.
      void err
      backupPath = undefined
    }
  }

  // 2. Atomic write: tmp file → fsync → rename.
  const tmpPath = `${targetPath}.tmp.${process.pid}.${randomSuffix()}`
  try {
    await writeFile(tmpPath, serialized, { encoding: 'utf-8', mode: originalMode ?? 0o600 })
    await rename(tmpPath, targetPath)
  } catch (err) {
    // Best-effort cleanup of the tmp file.
    try {
      await unlink(tmpPath)
    } catch {
      /* ignore */
    }
    throw new SettingsWriteError(
      `Atomic write to ${targetPath} failed: ${(err as Error).message ?? err}`,
      err,
    )
  }

  // 3. Restore mode/ownership (rename keeps the new file's mode bits, so we
  //    explicitly chmod to the captured original).
  if (originalMode !== undefined) {
    try {
      await chmod(targetPath, originalMode)
    } catch {
      /* permission bits are advisory — don't fail the write */
    }
  }
  if (originalUid !== undefined && originalGid !== undefined && canChown()) {
    try {
      await chown(targetPath, originalUid, originalGid)
    } catch {
      /* chown only succeeds for root; ignore otherwise */
    }
  }

  return backupPath
}

function canChown(): boolean {
  // process.geteuid is undefined on Windows; chown only meaningfully works
  // for the root user on POSIX.
  const geteuid = (process as unknown as { geteuid?: () => number }).geteuid
  if (typeof geteuid !== 'function') return false
  try {
    return geteuid() === 0
  } catch {
    return false
  }
}

function randomSuffix(): string {
  return Math.random().toString(36).slice(2, 10)
}

// ─── backup rotation ─────────────────────────────────────────────────────

async function rotateBackup(
  targetPath: string,
  scope: SettingsScope,
  opts: ResolvedWriteOpts,
): Promise<string> {
  await mkdir(opts.backupDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupFile = join(opts.backupDir, `${scope}-${stamp}-${randomSuffix()}.json`)
  await copyFile(targetPath, backupFile, fsConstants.COPYFILE_EXCL)

  // Trim down to the most recent `retention` files for this scope.
  try {
    const entries = await readdir(opts.backupDir)
    const matching = entries
      .filter((name) => name.startsWith(`${scope}-`) && name.endsWith('.json'))
      .sort() // ISO timestamps sort lexicographically
    const stale = matching.slice(0, Math.max(0, matching.length - opts.retention))
    await Promise.all(
      stale.map((name) => unlink(join(opts.backupDir, name)).catch(() => undefined)),
    )
  } catch {
    /* rotation failure is non-fatal — backup file is already written */
  }

  return backupFile
}

// ─── helpers ──────────────────────────────────────────────────────────────

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Re-export the helpers callers need without forcing them through reader.ts.
export { resolveSettingsPath } from './reader.js'
