/**
 * Passive (tier2) watcher — recursive chokidar watch on rootDir.
 * Detects any .jsonl file change in Claude Code's projects directory.
 *
 * chokidar config locked from T2 SPIKE-RESULTS:
 *   - usePolling: false — native inotify p99=1ms (vs polling p99=52ms)
 *   - depth: 3         — covers <encoded>/<uuid>.jsonl AND <uuid>/subagents/agent-*.jsonl
 *   - awaitWriteFinish: false — byte-offset cursor handles partial writes (T2 confirmed)
 */

import chokidar from 'chokidar'
import type { CcmLogger } from '../../logging.js'

// ─── Types ───────────────────────────────────────────────────────────────────

export type FileEventType = 'add' | 'change' | 'unlink'

export interface PassiveWatcherOptions {
  rootDir: string
  onFileEvent: (path: string, event: FileEventType) => void | Promise<void>
  logger: CcmLogger
}

export interface PassiveWatcherHandle {
  /** Resolves when chokidar fires 'ready' (initial scan complete) */
  ready: Promise<void>
  /** Close the watcher and release inotify watches */
  close: () => Promise<void>
  /** Current watched file list (for diagnostics) */
  getWatchedFiles: () => string[]
}

// ─── Factory ─────────────────────────────────────────────────────────────────

const READY_TIMEOUT_MS = 10_000

export function startPassiveWatcher(opts: PassiveWatcherOptions): PassiveWatcherHandle {
  const { rootDir, onFileEvent, logger } = opts

  const watcher = chokidar.watch(rootDir, {
    usePolling: false,
    persistent: true,
    ignoreInitial: true, // 'ready' marks scan done; T6 cold-start handles existing files
    depth: 3, // <encoded>/<uuid>.jsonl + <uuid>/subagents/agent-*.jsonl
    ignored: [
      /(^|[/\\])\./, // dotfiles
      /\.bak$/,
      /\.tmp$/,
      /\.meta\.json$/, // subagent companion meta files (not JSONL)
    ],
    awaitWriteFinish: false, // byte-offset cursor handles partial writes (T2 finding)
  })

  // Ready promise with timeout
  const readyPromise = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          `Passive watcher: ready event not received within ${READY_TIMEOUT_MS}ms. inotify limit may be exhausted.`,
        ),
      )
    }, READY_TIMEOUT_MS)

    watcher.on('ready', () => {
      clearTimeout(timer)
      logger.info({ rootDir }, 'passive watcher: initial scan complete')
      resolve()
    })
  })

  // File events
  const handleEvent = (event: FileEventType) => (path: string) => {
    if (!path.endsWith('.jsonl')) return
    try {
      const result = onFileEvent(path, event)
      if (result instanceof Promise) {
        result.catch((err: unknown) => {
          logger.warn({ path, event, err }, 'passive watcher: file event handler error')
        })
      }
    } catch (err) {
      logger.warn({ path, event, err }, 'passive watcher: file event handler threw')
    }
  }

  watcher.on('add', handleEvent('add'))
  watcher.on('change', handleEvent('change'))
  watcher.on('unlink', handleEvent('unlink'))

  // Error handler — especially ENOSPC (inotify limit exhausted)
  watcher.on('error', (err: unknown) => {
    if ((err as NodeJS.ErrnoException).code === 'ENOSPC') {
      logger.error(
        { err, suggestion: 'sysctl -w fs.inotify.max_user_watches=524288' },
        'passive watcher: inotify watch limit exhausted (ENOSPC). Degraded operation — some file changes may be missed.',
      )
    } else {
      logger.error({ err }, 'passive watcher: chokidar error')
    }
    // Don't crash — degraded operation
  })

  return {
    ready: readyPromise,

    async close(): Promise<void> {
      await watcher.close()
      logger.debug({ rootDir }, 'passive watcher: closed')
    },

    getWatchedFiles(): string[] {
      const watched = watcher.getWatched()
      const files: string[] = []
      for (const [dir, names] of Object.entries(watched)) {
        for (const name of names) {
          if (name.endsWith('.jsonl')) {
            files.push(`${dir}/${name}`)
          }
        }
      }
      return files
    },
  }
}
