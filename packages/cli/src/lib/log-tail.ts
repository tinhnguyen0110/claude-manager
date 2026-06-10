// Log tail helpers — Sprint 5 / T27.
//
// Reads across daily-rotated `server-YYYY-MM-DD.log` files. Newest file is
// drained last, so `tail N` returns the most-recent N lines spanning rotation
// boundaries. Pino emits one JSON object per line; `--error` filters by
// `level >= 50` and `--json` controls output format.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const LOG_FILE_RE = /^server-(\d{4}-\d{2}-\d{2})\.log$/

export interface TailOpts {
  logsDir: string
  tail: number
  errorOnly: boolean
  json: boolean
}

export interface TailResult {
  lines: string[]
  filesRead: string[]
}

/**
 * Returns the most-recent `tail` log lines (errorOnly + json applied).
 * Output strings are ready to write to stdout (each ends in '\n').
 */
export function tailLogs(opts: TailOpts): TailResult {
  const files = listLogFiles(opts.logsDir)
  if (files.length === 0) return { lines: [], filesRead: [] }

  // Walk newest → oldest, accumulating until we have `tail` matching lines.
  // Then reverse so output is chronological.
  const buffer: string[] = []
  const filesRead: string[] = []
  outer: for (let i = files.length - 1; i >= 0; i--) {
    const file = files[i]
    if (file === undefined) continue
    const path = join(opts.logsDir, file)
    filesRead.push(path)
    const text = readFileSync(path, 'utf-8')
    const fileLines = text.split('\n').filter((l) => l.length > 0)
    for (let j = fileLines.length - 1; j >= 0; j--) {
      const line = fileLines[j]
      if (line === undefined) continue
      if (opts.errorOnly && !isErrorLevel(line)) continue
      buffer.push(formatLine(line, opts.json))
      if (buffer.length >= opts.tail) break outer
    }
  }
  return { lines: buffer.reverse(), filesRead }
}

/** Find every `server-YYYY-MM-DD.log` file in `logsDir`, sorted by date asc. */
export function listLogFiles(logsDir: string): string[] {
  let entries: string[]
  try {
    entries = readdirSync(logsDir)
  } catch {
    return []
  }
  return entries
    .filter((e) => LOG_FILE_RE.test(e))
    .filter((e) => {
      try {
        return statSync(join(logsDir, e)).isFile()
      } catch {
        return false
      }
    })
    .sort() // ISO dates sort lexicographically
}

function isErrorLevel(line: string): boolean {
  // Pino emits `{"level":50,...}` etc. We parse defensively — non-JSON lines
  // (rare; e.g., manual writes) are NOT errors.
  try {
    const parsed = JSON.parse(line) as { level?: number }
    return typeof parsed.level === 'number' && parsed.level >= 50
  } catch {
    return false
  }
}

function formatLine(raw: string, json: boolean): string {
  if (json) return raw + '\n'
  // Human-friendly: `<time> <level> <msg> <ctx>`. Falls back to raw line if
  // the entry isn't JSON.
  try {
    const parsed = JSON.parse(raw) as {
      level?: number
      time?: string | number
      msg?: string
      requestId?: string
    }
    const ts = parsed.time ?? ''
    const level = LEVEL_NAMES[parsed.level ?? 30] ?? String(parsed.level ?? '?')
    const reqId = parsed.requestId ? ` [${parsed.requestId}]` : ''
    const msg = parsed.msg ?? ''
    return `${String(ts)} ${level}${reqId} ${msg}\n`
  } catch {
    return raw + '\n'
  }
}

const LEVEL_NAMES: Record<number, string> = {
  10: 'TRACE',
  20: 'DEBUG',
  30: 'INFO ',
  40: 'WARN ',
  50: 'ERROR',
  60: 'FATAL',
}
