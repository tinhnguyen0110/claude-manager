// settings.json reader — Sprint 3 / T16. Foundation for ADR-007.
//
// Responsibilities:
//   1. Resolve the on-disk path for a given scope.
//   2. Read the raw text (returning empty result if the file is missing).
//   3. Parse JSON, throwing `SettingsParseError` with line/col on failure.
//   4. Split the parsed object into `known` vs `unknown` per `KNOWN_FIELD_LIST`.
//      The `env` sub-object is split recursively per `KNOWN_ENV_KEYS`.
//   5. Preserve `rawText` for byte-level round-trip verification by tests
//      and the writer (T17 will use it to detect concurrent external edits).
//
// Non-responsibilities (handled elsewhere):
//   - Schema validation of known fields (writer / route handler concern).
//   - Encryption of secrets (Sprint 13).
//   - Atomic write-back (writer T17).

import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { KNOWN_ENV_KEYS, KNOWN_FIELDS } from './known-fields.js'

/**
 * Settings scope.
 *
 * `'user'` is the canonical OpenAPI / Claude Code term — it refers to
 * `~/.claude/settings.json` (the per-user config). `'global'` is an
 * accepted alias kept for backward compatibility with internal callers
 * (tests + earlier sprints predate the OpenAPI spec). New API surfaces
 * should use `'user'`.
 */
export type SettingsScope = 'user' | 'global' | 'project' | 'local'

/**
 * `known` and `unknown` are intentionally typed as plain records: schema
 * validation is a separate concern (handled at the API boundary). The reader's
 * only contract is "every key is preserved, in the right bucket".
 */
export interface ReadResult {
  scope: SettingsScope
  path: string
  known: Record<string, unknown>
  unknown: Record<string, unknown>
  /** Raw bytes as read from disk. Empty `'{}'` when the file is missing. */
  rawText: string
  /** True when the file existed at read time. */
  fileExists: boolean
}

export interface ReadOptions {
  /** Working directory for `project` / `local` scopes. Defaults to `process.cwd()`. */
  cwd?: string
  /** Override the home directory for `global` scope. Defaults to `os.homedir()`. */
  home?: string
}

export type SettingsParseErrorCode = 'parse_error' | 'invalid_root' | 'unsafe_key'

export class SettingsParseError extends Error {
  override readonly name = 'SettingsParseError'
  readonly code: SettingsParseErrorCode
  readonly line: number
  readonly column: number
  readonly position: number
  readonly path: string

  constructor(
    message: string,
    info: {
      line: number
      column: number
      position: number
      path: string
      code?: SettingsParseErrorCode
    },
  ) {
    super(message)
    this.code = info.code ?? 'parse_error'
    this.line = info.line
    this.column = info.column
    this.position = info.position
    this.path = info.path
  }
}

// ─── public API ────────────────────────────────────────────────────────────

export function resolveSettingsPath(scope: SettingsScope, options: ReadOptions = {}): string {
  const cwd = options.cwd ?? process.cwd()
  const home = options.home ?? homedir()
  switch (scope) {
    case 'user':
    case 'global': // alias of 'user' — see SettingsScope JSDoc
      return join(home, '.claude', 'settings.json')
    case 'project':
      return resolve(cwd, '.claude', 'settings.json')
    case 'local':
      return resolve(cwd, '.claude', 'settings.local.json')
    /* c8 ignore next 2 */
    default: {
      const exhaustive: never = scope
      throw new Error(`unhandled scope: ${String(exhaustive)}`)
    }
  }
}

/**
 * Read settings.json for the given scope.
 *
 * Errors:
 *   - File missing → returns `{known:{}, unknown:{}, rawText:'{}', fileExists:false}`.
 *   - Permission/IO error other than ENOENT → re-thrown (caller surfaces 500).
 *   - Malformed JSON → `SettingsParseError` (caller surfaces 422).
 *
 * Never throws on schema validity — that's the writer's concern.
 */
export async function readSettingsJson(
  scope: SettingsScope,
  options: ReadOptions = {},
): Promise<ReadResult> {
  const path = resolveSettingsPath(scope, options)
  let rawText: string
  try {
    rawText = await readFile(path, 'utf-8')
  } catch (err) {
    if (isNotFound(err)) {
      return {
        scope,
        path,
        known: {},
        unknown: {},
        rawText: '{}',
        fileExists: false,
      }
    }
    throw err
  }

  // Empty / whitespace-only file → treat like missing (Claude Code does the
  // same — an empty settings.json is functionally absent).
  if (rawText.trim() === '') {
    return { scope, path, known: {}, unknown: {}, rawText, fileExists: true }
  }

  // ADR-007 security exception: `__proto__` as a JSON key is a documented
  // prototype-pollution vector (OWASP). It also can't survive a round-trip
  // through CCM safely — JSON.parse creates `__proto__` as an own property
  // (per ES2020+), but spread operations (`{...obj}`) invoke the
  // `__proto__` setter on Object.prototype and silently lose the data.
  // We reject at the read boundary with a clear error rather than try to
  // preserve.  T18 fast-check found the loss bug; team lead requested
  // outright rejection. Two layers: a fast pre-scan (catches literal
  // `"__proto__"` keys) plus a post-parse own-property walk (catches
  // unicode-escaped variants like `"__proto__"`).
  if (UNSAFE_KEY_PRE_SCAN.test(rawText)) {
    throw new SettingsParseError(
      `'__proto__' as a JSON key is not allowed in settings.json (security: prototype pollution)`,
      { line: 1, column: 1, position: 0, path, code: 'unsafe_key' },
    )
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch (err) {
    throw toParseError(err, rawText, path)
  }

  if (!isPlainObject(parsed)) {
    throw new SettingsParseError(
      `settings.json must be a JSON object at the top level, got ${typeOf(parsed)}`,
      { line: 1, column: 1, position: 0, path, code: 'invalid_root' },
    )
  }

  if (containsUnsafeKey(parsed)) {
    throw new SettingsParseError(
      `'__proto__' as a JSON key is not allowed in settings.json (security: prototype pollution)`,
      { line: 1, column: 1, position: 0, path, code: 'unsafe_key' },
    )
  }

  const { known, unknown } = splitKnownUnknown(parsed)
  return { scope, path, known, unknown, rawText, fileExists: true }
}

/**
 * Pure split helper — exported so the writer (T17) and tests can re-use it
 * without touching the filesystem.
 */
export function splitKnownUnknown(input: Record<string, unknown>): {
  known: Record<string, unknown>
  unknown: Record<string, unknown>
} {
  const known: Record<string, unknown> = {}
  const unknown: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(input)) {
    if (key === 'env' && isPlainObject(value)) {
      // Recursive split for env subkeys per ADR-007.
      const knownEnv: Record<string, unknown> = {}
      const unknownEnv: Record<string, unknown> = {}
      for (const [envKey, envValue] of Object.entries(value)) {
        if (KNOWN_ENV_KEYS.has(envKey)) {
          knownEnv[envKey] = envValue
        } else {
          unknownEnv[envKey] = envValue
        }
      }
      if (Object.keys(knownEnv).length > 0) known.env = knownEnv
      if (Object.keys(unknownEnv).length > 0) unknown.env = unknownEnv
      continue
    }
    if (KNOWN_FIELDS.has(key)) {
      known[key] = value
    } else {
      unknown[key] = value
    }
  }

  return { known, unknown }
}

// ─── helpers ───────────────────────────────────────────────────────────────

/**
 * Pre-parse regex — matches the literal token sequence `"__proto__"` followed
 * by `:`. Catches the vast majority of attacks without parsing. Over-strict
 * on edge cases (e.g. inside a string-content value containing the substring
 * `"__proto__":`), accepted per ADR-007's "fail loudly" stance.
 */
const UNSAFE_KEY_PRE_SCAN = /"__proto__"\s*:/

/**
 * Recursive own-property walk — catches unicode-escaped variants like
 * `"__proto__"` that decode to `__proto__` after parse.
 * Plain objects only; arrays are walked element-by-element.
 */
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

function isNotFound(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: unknown }).code === 'ENOENT'
  )
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function typeOf(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

/**
 * Convert a `JSON.parse` error into a `SettingsParseError` carrying line/col.
 * Both V8 and Bun include `at position N` in the message — we extract N and
 * map it back to 1-based (line, column).
 */
function toParseError(err: unknown, text: string, path: string): SettingsParseError {
  const message = err instanceof Error ? err.message : String(err)
  const position = extractPosition(message, text)
  const { line, column } = positionToLineCol(text, position)
  return new SettingsParseError(`${message} (line ${line}, column ${column})`, {
    line,
    column,
    position,
    path,
  })
}

function extractPosition(message: string, text: string): number {
  // V8 / Bun: "at position 42" or "at position 42 (line 3 column 5)" — also
  // accept "line N column M" for engines that don't emit position.
  const posMatch = /at position (\d+)/i.exec(message)
  if (posMatch?.[1] !== undefined) {
    return Number.parseInt(posMatch[1], 10)
  }
  const lineColMatch = /line (\d+) column (\d+)/i.exec(message)
  if (lineColMatch?.[1] !== undefined && lineColMatch[2] !== undefined) {
    return lineColToPosition(text, Number(lineColMatch[1]), Number(lineColMatch[2]))
  }
  return 0
}

function positionToLineCol(text: string, position: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(position, text.length))
  let line = 1
  let lastNewline = -1
  for (let i = 0; i < clamped; i++) {
    if (text.charCodeAt(i) === 10) {
      // '\n'
      line += 1
      lastNewline = i
    }
  }
  const column = clamped - lastNewline
  return { line, column }
}

function lineColToPosition(text: string, line: number, column: number): number {
  if (line <= 1) return Math.max(0, column - 1)
  let currentLine = 1
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      currentLine += 1
      if (currentLine === line) {
        return i + column
      }
    }
  }
  return text.length
}
