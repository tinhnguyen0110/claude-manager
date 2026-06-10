/**
 * Cold-start catchup — replays JSONL content missed while server was down.
 *
 * THE differentiator vs hook-based ingestion: hooks lose data when server is
 * down; JSONL + cursors recover everything on next boot.
 *
 * Algorithm (sequential, per dispatch):
 *   1. Discover all *.jsonl files under rootDir (recursive walk, one-shot)
 *   2. Discover subagent companions via discoverSubagents()
 *   3. For each file: stat → compare cursor → skip or parseIncremental → applyParseResult
 *   4. Return CatchupResult with totals
 *
 * Performance note (2026-05-03): real ~/.claude/projects/ has 2600+ files.
 * Skip condition (size unchanged) makes repeated cold-starts fast — only new/
 * changed files are re-parsed. First-ever cold-start on full history may take
 * several minutes; architect is aware (T6 dispatch).
 */

import { readdirSync, statSync, existsSync } from 'node:fs'
import { join, basename, extname } from 'node:path'
import type { CcmDb } from '../../db/index.js'
import type { CcmLogger } from '../../logging.js'
import type { parseIncremental } from '../parser/jsonl-incremental.js'
import type { routeLine } from '../parser/line-router.js'
import { discoverSubagents, isSubagentFile } from '../watcher/subagent-walker.js'
import { getCursor, deleteCursor } from './cursors.js'
import { applyParseResult } from './db-writer.js'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface CatchupOptions {
  rootDir: string
  db: CcmDb
  parser: typeof parseIncremental
  router: typeof routeLine
  logger: CcmLogger
}

export interface CatchupResult {
  filesScanned: number
  filesSkipped: number
  filesParsed: number
  totalLinesIngested: number
  totalEventsInserted: number
  totalToolCallsInserted: number
  totalTasksUpserted: number
  durationMs: number
  errors: Array<{ path: string; error: string }>
}

// ─── File discovery ───────────────────────────────────────────────────────────

/**
 * Recursive walk collecting all *.jsonl files (not .meta.json, not .bak, etc).
 * Returns empty array if rootDir doesn't exist.
 */
function walkJsonlFiles(dir: string, depth = 0, maxDepth = 4): string[] {
  if (depth > maxDepth) return []
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
  const files: string[] = []
  for (const entry of entries) {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...walkJsonlFiles(fullPath, depth + 1, maxDepth))
    } else if (
      entry.isFile() &&
      entry.name.endsWith('.jsonl') &&
      !entry.name.endsWith('.meta.json')
    ) {
      files.push(fullPath)
    }
  }
  return files
}

// ─── Cold-start catchup ───────────────────────────────────────────────────────

export async function coldStartCatchup(opts: CatchupOptions): Promise<CatchupResult> {
  const { rootDir, db, parser, logger } = opts
  const startMs = Date.now()

  const result: CatchupResult = {
    filesScanned: 0,
    filesSkipped: 0,
    filesParsed: 0,
    totalLinesIngested: 0,
    totalEventsInserted: 0,
    totalToolCallsInserted: 0,
    totalTasksUpserted: 0,
    durationMs: 0,
    errors: [],
  }

  // rootDir missing → fresh install, no work to do
  if (!existsSync(rootDir)) {
    logger.info({ rootDir }, 'cold-start: rootDir not found — skipping catchup (fresh install)')
    result.durationMs = Date.now() - startMs
    return result
  }

  // 1. Discover all JSONL files
  const allFiles = walkJsonlFiles(rootDir)
  if (allFiles.length === 0) {
    logger.info({ rootDir }, 'cold-start: no .jsonl files found')
    result.durationMs = Date.now() - startMs
    return result
  }
  logger.info({ rootDir, fileCount: allFiles.length }, 'cold-start: discovered JSONL files')

  // 2. Build subagent companion map (path → SubagentInfo) for O(1) lookup
  const subagentInfos = await discoverSubagents(rootDir)
  const subagentByPath = new Map(subagentInfos.map((s) => [s.companionPath, s]))

  // 3. Process each file sequentially
  for (let i = 0; i < allFiles.length; i++) {
    const filePath = allFiles[i]!
    result.filesScanned++

    // Progress log every 100 files
    if (i > 0 && i % 100 === 0) {
      logger.info(
        {
          processed: i,
          total: allFiles.length,
          parsed: result.filesParsed,
          skipped: result.filesSkipped,
        },
        'cold-start: progress',
      )
    }

    try {
      // a. Stat file
      let currentSize: number
      try {
        currentSize = statSync(filePath).size
      } catch {
        // File deleted between discovery and stat
        const existing = getCursor(db, filePath)
        if (existing) deleteCursor(db, filePath)
        result.errors.push({ path: filePath, error: 'ENOENT: file deleted between scan and stat' })
        continue
      }

      // b. Read existing cursor (default 0 if none)
      const cursor = getCursor(db, filePath)
      const byteOffset = cursor?.byteOffset ?? 0
      const lastSeenSize = cursor?.lastSeenSize ?? 0

      // c. Skip if size hasn't changed since last cursor
      if (currentSize === byteOffset && currentSize === lastSeenSize && currentSize > 0) {
        result.filesSkipped++
        continue
      }

      // d. Parse from cursor
      const parseResult = await parser(filePath, { byteOffset, lastSeenSize })

      if (
        parseResult.lines.length === 0 &&
        parseResult.errors.filter((e) => e.reason !== 'eof_midline').length === 0
      ) {
        // Nothing new (or only partial line at EOF) — just update cursor
        result.filesSkipped++
      } else {
        result.filesParsed++
        result.totalLinesIngested += parseResult.lines.length
      }

      // e+f. Derive sessionId + agentId
      const subagentInfo = subagentByPath.get(filePath) ?? isSubagentFile(filePath)
      const sessionId = subagentInfo ? subagentInfo.parentSessionId : basename(filePath, '.jsonl')
      const agentId = subagentInfo?.agentId

      // g. Apply to DB (includes cursor upsert)
      const applyResult = applyParseResult(db, parseResult, sessionId, filePath, agentId)
      result.totalEventsInserted += applyResult.eventsInserted
      result.totalToolCallsInserted += applyResult.toolCallsInserted
      result.totalTasksUpserted += applyResult.tasksUpserted
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      logger.warn({ path: filePath, err: msg }, 'cold-start: error processing file')
      result.errors.push({ path: filePath, error: msg })
    }
  }

  result.durationMs = Date.now() - startMs
  logger.info(
    {
      filesScanned: result.filesScanned,
      filesSkipped: result.filesSkipped,
      filesParsed: result.filesParsed,
      totalLinesIngested: result.totalLinesIngested,
      totalEventsInserted: result.totalEventsInserted,
      durationMs: result.durationMs,
    },
    'cold-start: catchup complete',
  )

  return result
}
