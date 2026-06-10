// `ccm serve` — Sprint 5 / T27.
//
// Wraps Sprint 4's `boot()` and adds:
//   • Sprint 36B — auto-init on first run when no install-state present.
//   • PID file management (write on start, clear on shutdown).
//   • Already-running detection — refuses to start if the PID file points at
//     a live process; cleans up stale PIDs.
//   • SIGINT / SIGTERM forwarded to `boot.shutdown()` for clean teardown.
//   • `--daemon` mode that re-spawns the same CLI invocation as a detached
//     child and returns control to the shell.

import { spawn } from 'node:child_process'
import { Bun } from './_bun.js' // small shim — see file
import { boot, type BootOptions, type BootResult } from '@ccm/server/server'
import { clearPid, isAlive, readPid, writePid } from '../lib/pid.js'
import { loadInstallState } from '../lib/install-state.js'
import { resolvePaths, type PathOverrides } from '../lib/paths.js'
import { runInit, type SettingsScope } from './init.js'

export interface ServeOpts extends PathOverrides {
  daemon?: boolean
  port?: number
  host?: string
  /**
   * Sprint 36B — when true (default), serve auto-runs `ccm init` if no
   * install-state.json is present. Set false to require an explicit
   * `ccm init` first.
   */
  autoInit?: boolean
  /**
   * Settings scope used by the auto-init pass (default `'user'`).
   */
  initScope?: SettingsScope
  /**
   * Internal: when re-spawned via `--daemon`, the child invocation gets
   * `__daemonChild: true` so it skips the spawn step and runs foreground.
   */
  __daemonChild?: boolean
}

export interface ServeResult {
  mode: 'foreground' | 'daemon-parent' | 'daemon-child'
  pid: number
  port: number
  host: string
}

const ALREADY_RUNNING_EXIT = 1

export async function runServe(opts: ServeOpts = {}): Promise<ServeResult> {
  const paths = resolvePaths(opts)

  // Daemon parent: spawn detached child + return.
  if (opts.daemon && !opts.__daemonChild) {
    return startDaemon(opts)
  }

  // Sprint 36B — auto-init on first run (single-command UX).
  // If no install-state exists, run `ccm init` before booting. `runInit` is
  // idempotent so re-running serve after a manual init is safe.
  if (opts.autoInit !== false) {
    const state = loadInstallState(opts)
    if (state === null) {
      const initOpts: { scope: SettingsScope } & PathOverrides = {
        scope: opts.initScope ?? 'user',
      }
      if (opts.home !== undefined) initOpts.home = opts.home
      if (opts.dataDir !== undefined) initOpts.dataDir = opts.dataDir
      process.stderr.write('ccm serve: no install detected — running `ccm init` first\n')
      await runInit(initOpts)
    }
  }

  // Foreground (or daemon-child): check existing PID first.
  const existing = readPid(opts)
  if (existing !== null) {
    if (isAlive(existing)) {
      process.stderr.write(
        `ccm serve: server already running on PID ${existing} (PID file: ${paths.pidPath})\n`,
      )
      process.exit(ALREADY_RUNNING_EXIT)
    }
    // Stale PID — clean up + log.
    process.stderr.write(`ccm serve: cleaning up stale PID file (process ${existing} is gone)\n`)
    clearPid(opts)
  }

  // Boot the server.
  const bootOpts: BootOptions = {}
  if (opts.port !== undefined) bootOpts.port = opts.port
  if (opts.host !== undefined) bootOpts.host = opts.host
  if (opts.home !== undefined) bootOpts.home = opts.home
  const booted = await boot(bootOpts)

  writePid(process.pid, opts)

  // Hand off the actual listener to Bun. We DON'T await this — Bun.serve is
  // long-lived. We register signal handlers so the process terminates
  // cleanly on SIGINT/SIGTERM.
  startListener(booted)
  registerSignalHandlers(booted, opts)

  return {
    mode: opts.__daemonChild ? 'daemon-child' : 'foreground',
    pid: process.pid,
    port: booted.server.port,
    host: booted.server.host,
  }
}

function startListener(booted: BootResult): void {
  Bun.serve({
    port: booted.server.port,
    hostname: booted.server.host,
    fetch: booted.app.fetch,
  })
  // eslint-disable-next-line no-console
  console.log(`[@ccm/server] listening on http://${booted.server.host}:${booted.server.port}`)
}

function registerSignalHandlers(booted: BootResult, opts: PathOverrides): void {
  const shutdown = async (signal: string): Promise<void> => {
    booted.logger.info({ signal }, 'shutdown signal received')
    try {
      await booted.shutdown()
    } finally {
      clearPid(opts)
      process.exit(0)
    }
  }
  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
}

function startDaemon(opts: ServeOpts): ServeResult {
  const args = ['run', process.argv[1] ?? '', 'serve', '--__daemon-child']
  if (opts.port !== undefined) args.push('--port', String(opts.port))
  if (opts.host !== undefined) args.push('--host', opts.host)
  const child = spawn('bun', args, {
    detached: true,
    stdio: 'ignore',
    env: process.env,
  })
  child.unref()
  // The child writes the PID file — give it a moment, but return promptly so
  // the user sees control return within ~1s.
  return {
    mode: 'daemon-parent',
    pid: child.pid ?? -1,
    port: opts.port ?? 3456,
    host: opts.host ?? '127.0.0.1',
  }
}
