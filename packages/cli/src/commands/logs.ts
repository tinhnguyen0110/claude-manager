// `ccm logs` — Sprint 5 / T27.
//
// Reads from `<dataDir>/logs/server-YYYY-MM-DD.log`. Supports:
//   --tail <N>   most recent N lines across rotated files (default 100)
//   --error      filter to pino level >= 50
//   --json       emit raw JSON lines instead of pretty-printed format

import { join } from 'node:path'
import { tailLogs } from '../lib/log-tail.js'
import { resolvePaths, type PathOverrides } from '../lib/paths.js'

export interface LogsOpts extends PathOverrides {
  tail?: number
  error?: boolean
  json?: boolean
  /**
   * Override the logs directory (test isolation). Defaults to
   * `<dataDir>/logs` per Sprint 4 logger convention.
   */
  logsDir?: string
}

export interface LogsResult {
  filesRead: string[]
  linesPrinted: number
}

const DEFAULT_TAIL = 100

/** Programmatic entry. Writes to the supplied stream (default `stdout`). */
export async function runLogs(
  opts: LogsOpts = {},
  out: NodeJS.WritableStream = process.stdout,
): Promise<LogsResult> {
  const paths = resolvePaths(opts)
  const logsDir = opts.logsDir ?? join(paths.dataDir, 'logs')
  const result = tailLogs({
    logsDir,
    tail: opts.tail ?? DEFAULT_TAIL,
    errorOnly: opts.error ?? false,
    json: opts.json ?? false,
  })
  for (const line of result.lines) out.write(line)
  return { filesRead: result.filesRead, linesPrinted: result.lines.length }
}
