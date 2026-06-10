/**
 * Watcher entry point — wires passive + tier1 + promotion-rules + subagent-walker.
 *
 * Per-file event flow:
 *   1. isSubagentFile(path) → derive sessionId (parent's UUID or filename basename)
 *   2. Debounce 50ms per path (inotify may fire multiple events in burst)
 *   3. Read cursor from fileCursors table (default {byteOffset:0, lastSeenSize:0})
 *   4. parseIncremental(path, cursor) → ParseResult
 *   5. applyParseResult(db, parseResult, sessionId, path, agentId?) → ApplyResult
 *   6. Broadcast SSE events for each newly-inserted event
 *   7. Update PromotionRules
 *   8. Errors → log warning + continue (watcher must not crash on bad file)
 */

import { homedir } from 'node:os'
import { join, basename } from 'node:path'
import { readdirSync, statSync } from 'node:fs'
import { eq } from 'drizzle-orm'
import { fileCursors } from '../../db/schema.js'
import type { CcmDb } from '../../db/index.js'
import type { CcmLogger } from '../../logging.js'
import type { SseBroadcaster } from '../../app.js'
import type { ParseResult } from '../parser/jsonl-incremental.js'
import { parseIncremental } from '../parser/jsonl-incremental.js'
import { routeLine } from '../parser/line-router.js'
import { applyParseResult } from '../sync/db-writer.js'
import { startPassiveWatcher } from './chokidar-passive.js'
import { createTier1Manager } from './tier1-active.js'
import { createPromotionRules } from './promotion-rules.js'
import { isSubagentFile } from './subagent-walker.js'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface WatcherStartOptions {
  rootDir?: string
  db: CcmDb
  parser?: typeof parseIncremental // injectable for tests
  router?: typeof routeLine // injectable for tests (used via applyParseResult)
  broadcaster: SseBroadcaster
  logger: CcmLogger
  activeWindowMs?: number // passed to promotion-rules
  debounceMs?: number // default 50ms
  sweepIntervalMs?: number // default 30_000ms
}

export interface WatcherHandle {
  ready: Promise<void>
  close: () => Promise<void>
  diagnostics: () => {
    active: string[]
    passive: string[]
    cursors: number
  }
  /** Sprint 89 T89-BE-3: parser health info */
  health: () => {
    lastParseAt: number | null
    watchedDirsCount: number
    cursorsCount: number
    isStale: boolean
  }
}

// ─── startWatcher ────────────────────────────────────────────────────────────

export async function startWatcher(opts: WatcherStartOptions): Promise<WatcherHandle> {
  const {
    db,
    broadcaster,
    logger,
    debounceMs = 50,
    sweepIntervalMs = 30_000,
    activeWindowMs,
  } = opts
  const rootDir = opts.rootDir ?? join(homedir(), '.claude', 'projects')
  const parserFn = opts.parser ?? parseIncremental

  const promotionOpts: { logger: CcmLogger; activeWindowMs?: number } = { logger }
  if (activeWindowMs !== undefined) promotionOpts.activeWindowMs = activeWindowMs
  const promotion = createPromotionRules(promotionOpts)
  const tier1 = createTier1Manager({
    // Use indirect call so trackedHandleFileChange (defined later) is resolved at call time
    onFileEvent: (path) => void trackedHandleFileChange(path),
    logger,
  })

  // Per-path debounce timers
  const debounceTimers = new Map<string, ReturnType<typeof setTimeout>>()

  // scheduleProcess is declared below (after trackedHandleFileChange is defined)

  async function handleFileChange(path: string): Promise<void> {
    // 1. Derive sessionId + optional agentId
    const subagentInfo = isSubagentFile(path)
    const sessionId = subagentInfo ? subagentInfo.parentSessionId : basename(path, '.jsonl')
    const agentId = subagentInfo?.agentId

    // 2. Read cursor
    const cursorRow = db.select().from(fileCursors).where(eq(fileCursors.jsonlPath, path)).get()
    const cursor = cursorRow
      ? { byteOffset: cursorRow.byteOffset, lastSeenSize: cursorRow.lastSeenSize ?? 0 }
      : { byteOffset: 0, lastSeenSize: 0 }

    // 3. Parse
    let parseResult: ParseResult
    try {
      parseResult = await parserFn(path, cursor)
    } catch (err: unknown) {
      const code =
        err instanceof Error && err.message.startsWith('JSONL_NOT_FOUND')
          ? 'file_deleted'
          : 'parse_error'

      if (code === 'file_deleted') {
        // File deleted between event and parse — remove cursor
        try {
          db.delete(fileCursors).where(eq(fileCursors.jsonlPath, path)).run()
        } catch {
          /* ignore */
        }
        logger.debug({ path }, 'watcher: file deleted — cursor removed')
      } else {
        logger.warn({ path, err }, 'watcher: parse error')
      }
      return
    }

    if (parseResult.lines.length === 0 && parseResult.errors.length === 0) {
      // Nothing new — still upsert cursor (file may have grown then rotated back)
      applyParseResult(db, parseResult, sessionId, path, agentId)
      return
    }

    // Log parse errors (malformed lines) without crashing
    for (const pe of parseResult.errors) {
      if (pe.reason !== 'eof_midline') {
        logger.warn(
          { path, reason: pe.reason, offset: pe.byteOffset },
          'watcher: parse error in line',
        )
      }
    }

    // 4. Apply to DB
    let applyResult
    try {
      applyResult = applyParseResult(db, parseResult, sessionId, path, agentId)
    } catch (err) {
      logger.error({ path, sessionId, err }, 'watcher: applyParseResult failed')
      return
    }

    // 5. Broadcast SSE events
    if (applyResult.eventsInserted > 0) {
      for (const line of parseResult.lines) {
        try {
          const outcome = (opts.router ?? routeLine)(line, sessionId)
          for (const ev of outcome.events) {
            const ssePub: { type: string; atMs: number; sessionId?: string; payload?: unknown } = {
              type: ev.eventType,
              atMs: ev.createdAt,
              payload: ev.payload,
            }
            if (ev.sessionId) ssePub.sessionId = ev.sessionId
            broadcaster.publish(ssePub)
          }
        } catch {
          /* non-critical */
        }
      }
    }

    // 6. Update promotion rules
    promotion.onFileEvent(path)
  }

  // Event handler for passive watcher — debounced
  const onPassiveEvent = (path: string, event: 'add' | 'change' | 'unlink') => {
    if (event === 'unlink') {
      // File removed — demote from tier1 if active, remove cursor
      tier1.demote(path)
      try {
        db.delete(fileCursors).where(eq(fileCursors.jsonlPath, path)).run()
      } catch {
        /* ignore */
      }
      return
    }
    promotion.onFileEvent(path)
    scheduleProcess(path)
  }

  // Sprint 89 T89-BE-1/2: track last parse time + fallback sweep state
  let lastParseAt: number | null = null

  // Wrap handleFileChange to track lastParseAt
  async function trackedHandleFileChange(path: string): Promise<void> {
    await handleFileChange(path)
    lastParseAt = Date.now()
  }

  // Sprint 89 T89-BE-2: fallback sweep — scan rootDir for JSONL files not in file_cursors
  // or whose mtime is newer than their cursor.updated_at. Belt-and-suspenders for when
  // chokidar misses events (e.g. inotify watch exhaustion on large ~/.claude/projects/).
  async function runFallbackSweep(): Promise<void> {
    let discovered = 0
    let queued = 0
    try {
      const entries = readdirSync(rootDir, { withFileTypes: true, encoding: 'utf-8' })
      for (const entry of entries) {
        if (!entry.isDirectory()) continue
        const projectDir = join(rootDir, String(entry.name))
        let files: import('node:fs').Dirent<string>[]
        try {
          files = readdirSync(projectDir, {
            withFileTypes: true,
            encoding: 'utf-8',
          }) as import('node:fs').Dirent<string>[]
        } catch {
          continue // permission error or deleted between scan and read
        }
        for (const file of files) {
          if (!file.isFile()) continue
          const fileName = String(file.name)
          if (!fileName.endsWith('.jsonl')) continue
          const filePath = join(projectDir, fileName)
          discovered++
          try {
            const fileStat = statSync(filePath)
            const cursorRow = db
              .select({ updatedAt: fileCursors.updatedAt })
              .from(fileCursors)
              .where(eq(fileCursors.jsonlPath, filePath))
              .get()

            // Queue for parse if: no cursor yet, or file mtime newer than cursor
            const needsParse = !cursorRow || fileStat.mtimeMs > (cursorRow.updatedAt ?? 0)
            if (needsParse) {
              queued++
              scheduleProcess(filePath)
            }
          } catch {
            // stat or db error — skip this file
          }
        }

        // Also check subagents/ subdir (depth:2)
        const subagentsDir = join(projectDir, 'subagents')
        try {
          const subFiles = readdirSync(subagentsDir, { withFileTypes: true, encoding: 'utf-8' })
          for (const sub of subFiles) {
            const subName = String(sub.name)
            if (!sub.isFile() || !subName.endsWith('.jsonl')) continue
            const subPath = join(subagentsDir, subName)
            discovered++
            try {
              const subStat = statSync(subPath)
              const subCursor = db
                .select({ updatedAt: fileCursors.updatedAt })
                .from(fileCursors)
                .where(eq(fileCursors.jsonlPath, subPath))
                .get()
              if (!subCursor || subStat.mtimeMs > (subCursor.updatedAt ?? 0)) {
                queued++
                scheduleProcess(subPath)
              }
            } catch {
              /* skip */
            }
          }
        } catch {
          /* no subagents dir — normal */
        }
      }
    } catch (err) {
      logger.warn({ err, rootDir }, 'watcher: fallback sweep error')
    }
    if (queued > 0) {
      logger.info({ discovered, queued, rootDir }, 'watcher: fallback sweep queued files')
    }
  }

  // Promotion sweep + fallback sweep combined
  const sweepInterval = setInterval(() => {
    // Tier promotion decisions
    const decisions = promotion.evaluate()
    for (const { path, nextTier } of decisions) {
      if (nextTier === 'active' && !tier1.isActive(path)) {
        tier1.promote(path)
      } else if (nextTier === 'passive' && tier1.isActive(path)) {
        tier1.demote(path)
      }
    }
    // Fallback sweep — catches new/modified files chokidar may have missed
    runFallbackSweep().catch((err) => {
      logger.warn({ err }, 'watcher: fallback sweep failed')
    })
  }, sweepIntervalMs)

  // Override scheduleProcess to use tracked handleFileChange
  function scheduleProcess(path: string): void {
    const existing = debounceTimers.get(path)
    if (existing) clearTimeout(existing)
    const timer = setTimeout(async () => {
      debounceTimers.delete(path)
      await trackedHandleFileChange(path)
    }, debounceMs)
    debounceTimers.set(path, timer)
  }

  // Start passive watcher
  const passive = startPassiveWatcher({
    rootDir,
    onFileEvent: onPassiveEvent,
    logger,
  })

  // Sprint 89 T89-BE-1: after initial scan, trigger immediate sweep to catch
  // files created between cold-start and watcher ready (race window), AND
  // any files chokidar may have missed due to inotify limits.
  passive.ready
    .then(() => {
      logger.info({ rootDir }, 'watcher: running initial fallback sweep after ready')
      return runFallbackSweep()
    })
    .catch((err) => {
      logger.warn({ err }, 'watcher: initial fallback sweep failed')
    })

  const STALE_THRESHOLD_MS = 5 * 60 * 1000 // 5 min

  return {
    ready: passive.ready,

    async close(): Promise<void> {
      clearInterval(sweepInterval)
      // Clear pending debounce timers
      for (const timer of debounceTimers.values()) clearTimeout(timer)
      debounceTimers.clear()
      tier1.closeAll()
      await passive.close()
      logger.info({ rootDir }, 'watcher: closed')
    },

    diagnostics() {
      const cursorCount = db.select().from(fileCursors).all().length
      return {
        active: tier1.getActive(),
        passive: passive.getWatchedFiles(),
        cursors: cursorCount,
      }
    },

    health() {
      const cursorCount = db.select().from(fileCursors).all().length
      const watchedFiles = passive.getWatchedFiles()
      const watchedDirs = new Set(watchedFiles.map((f) => f.split('/').slice(0, -1).join('/')))
      const isStale =
        lastParseAt === null
          ? false // no data yet — not stale, just new
          : Date.now() - lastParseAt > STALE_THRESHOLD_MS
      return {
        lastParseAt,
        watchedDirsCount: watchedDirs.size,
        cursorsCount: cursorCount,
        isStale,
      }
    },
  }
}
