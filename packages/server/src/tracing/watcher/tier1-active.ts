/**
 * Tier1 active watcher — per-file fs.watch for currently-active session files.
 *
 * Uses native fs.watch (verified working on Bun/Linux, 2026-05-03).
 * Lower overhead than chokidar for a small set of hot files.
 *
 * Lifecycle:
 *   - promote(path): start watching a specific file
 *   - demote(path): stop watching (clear fs.watch handle)
 *   - closeAll(): demote all (called on shutdown)
 *
 * Note: handle leak prevention — every promote MUST have a corresponding demote
 * or closeAll. The Tier1Manager tracks all active handles to ensure cleanup.
 */

import { watch as fsWatch, existsSync } from 'node:fs'
import type { FSWatcher } from 'node:fs'
import type { CcmLogger } from '../../logging.js'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface Tier1WatcherHandle {
  jsonlPath: string
  promotedAt: number
  close: () => void
}

export interface Tier1Manager {
  /** Start active per-file watch */
  promote: (jsonlPath: string) => Tier1WatcherHandle
  /** Stop active watch */
  demote: (jsonlPath: string) => void
  isActive: (jsonlPath: string) => boolean
  getActive: () => string[]
  closeAll: () => void
}

// ─── Factory ─────────────────────────────────────────────────────────────────

export function createTier1Manager(opts: {
  onFileEvent: (path: string) => void | Promise<void>
  logger: CcmLogger
}): Tier1Manager {
  const { onFileEvent, logger } = opts
  const handles = new Map<string, { handle: Tier1WatcherHandle; watcher: FSWatcher }>()

  function makeChangeHandler(jsonlPath: string) {
    return (_event: string) => {
      try {
        const result = onFileEvent(jsonlPath)
        if (result instanceof Promise) {
          result.catch((err: unknown) => {
            logger.warn({ jsonlPath, err }, 'tier1: file event handler error')
          })
        }
      } catch (err) {
        logger.warn({ jsonlPath, err }, 'tier1: file event handler threw')
      }
    }
  }

  return {
    promote(jsonlPath: string): Tier1WatcherHandle {
      // Idempotent: return existing handle if already active
      const existing = handles.get(jsonlPath)
      if (existing) return existing.handle

      if (!existsSync(jsonlPath)) {
        logger.warn({ jsonlPath }, 'tier1: cannot promote — file does not exist')
        // Return a no-op handle
        const noopHandle: Tier1WatcherHandle = {
          jsonlPath,
          promotedAt: Date.now(),
          close: () => undefined,
        }
        return noopHandle
      }

      const handler = makeChangeHandler(jsonlPath)
      let watcher: FSWatcher

      try {
        watcher = fsWatch(jsonlPath, { persistent: true }, handler)
      } catch (err) {
        logger.warn({ jsonlPath, err }, 'tier1: failed to start fs.watch')
        const noopHandle: Tier1WatcherHandle = {
          jsonlPath,
          promotedAt: Date.now(),
          close: () => undefined,
        }
        return noopHandle
      }

      watcher.on('error', (err: Error) => {
        logger.warn({ jsonlPath, err }, 'tier1: fs.watch error — demoting')
        handles.delete(jsonlPath)
        try {
          watcher.close()
        } catch {
          /* ignore */
        }
      })

      const handle: Tier1WatcherHandle = {
        jsonlPath,
        promotedAt: Date.now(),
        close: () => {
          try {
            watcher.close()
          } catch {
            /* ignore */
          }
          handles.delete(jsonlPath)
        },
      }

      handles.set(jsonlPath, { handle, watcher })
      logger.debug({ jsonlPath }, 'tier1: promoted to active watch')
      return handle
    },

    demote(jsonlPath: string): void {
      const entry = handles.get(jsonlPath)
      if (!entry) return
      entry.handle.close()
      logger.debug({ jsonlPath }, 'tier1: demoted to passive')
    },

    isActive(jsonlPath: string): boolean {
      return handles.has(jsonlPath)
    },

    getActive(): string[] {
      return [...handles.keys()]
    },

    closeAll(): void {
      for (const [path, entry] of handles) {
        try {
          entry.handle.close()
        } catch {
          /* ignore */
        }
        logger.debug({ path }, 'tier1: closed on shutdown')
      }
      handles.clear()
    },
  }
}
