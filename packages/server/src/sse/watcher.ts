// settings.json file watcher — Sprint 4 / T23.
// Watches the global + project settings.json files; on change, debounces
// and broadcasts a `settings.changed` event so the dashboard can refetch
// without the user clicking Refresh.

import { access, watch as fsWatch, type FSWatcher } from 'node:fs'
import type { Broadcaster } from './broadcaster.js'
import type { CcmLogger } from '../logging.js'

export interface WatcherOptions {
  globalPath: string
  projectPath: string
  /** Debounce duration. Editors save-rename burst rapidly — 250ms quiets that. */
  debounceMs?: number
  logger?: CcmLogger
}

interface WatchedScope {
  scope: 'global' | 'project'
  path: string
  watcher: FSWatcher | undefined
  pendingTimer: ReturnType<typeof setTimeout> | undefined
}

export class SettingsWatcher {
  private readonly debounceMs: number
  private readonly scopes: WatchedScope[]
  private readonly broadcaster: Broadcaster
  private readonly logger: CcmLogger | undefined

  constructor(broadcaster: Broadcaster, opts: WatcherOptions) {
    this.broadcaster = broadcaster
    this.debounceMs = opts.debounceMs ?? 250
    this.logger = opts.logger
    this.scopes = [
      { scope: 'global', path: opts.globalPath, watcher: undefined, pendingTimer: undefined },
      { scope: 'project', path: opts.projectPath, watcher: undefined, pendingTimer: undefined },
    ]
  }

  start(): void {
    for (const scope of this.scopes) {
      try {
        // `recursive: false` is the default; we explicitly want to watch a
        // single file. fs.watch on a file works on every platform Bun
        // targets, but emits 'rename' on editor save-replace; we re-stat
        // before broadcasting to filter ghost events.
        scope.watcher = fsWatch(scope.path, { persistent: false }, (eventType) => {
          this.handleChange(scope, eventType)
        })
      } catch (err) {
        // Missing file is fine — we still want the rest of CCM to boot. Log
        // once, don't crash. The dashboard sees an empty settings GET until
        // the file appears.
        this.logger?.warn(
          { path: scope.path, scope: scope.scope, err: errSummary(err) },
          'settings watcher could not attach (file missing or permission denied)',
        )
      }
    }
  }

  stop(): void {
    for (const scope of this.scopes) {
      if (scope.pendingTimer) {
        clearTimeout(scope.pendingTimer)
        scope.pendingTimer = undefined
      }
      try {
        scope.watcher?.close()
      } catch {
        /* idempotent */
      }
      scope.watcher = undefined
    }
  }

  private handleChange(scope: WatchedScope, eventType: string): void {
    if (scope.pendingTimer) clearTimeout(scope.pendingTimer)
    scope.pendingTimer = setTimeout(() => {
      scope.pendingTimer = undefined
      // For 'rename' events the file may have been replaced (atomic-write
      // pattern from our own writer.ts) — confirm it still exists before
      // broadcasting. If gone, swallow the event; the next change will
      // fire when the new file lands.
      if (eventType === 'rename') {
        access(scope.path, (err) => {
          if (err) {
            this.logger?.debug(
              { path: scope.path, scope: scope.scope },
              'rename event ignored — file no longer accessible',
            )
            return
          }
          this.emit(scope)
        })
        return
      }
      this.emit(scope)
    }, this.debounceMs)
  }

  private emit(scope: WatchedScope): void {
    this.broadcaster.publish({
      type: 'settings.changed',
      atMs: Date.now(),
      payload: { scope: scope.scope, path: scope.path },
    })
    this.logger?.info({ scope: scope.scope, path: scope.path }, 'settings.json change broadcast')
  }
}

function errSummary(err: unknown): { name: string; message: string } {
  if (err instanceof Error) return { name: err.name, message: err.message }
  return { name: 'unknown', message: String(err) }
}
