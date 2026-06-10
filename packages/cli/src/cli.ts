// `ccm` CLI entry — Sprint 5 / T26.
//
// Single commander program that hosts every subcommand. Each subcommand
// delegates to a programmatic `runX(opts)` so tests + tester's smoke suite
// can exercise the same logic without spawning a subprocess.
//
// Errors:
//   - Permission denied / IO problems on ~/.claude → exit code 2 with a
//     clear message (per the dispatch's defensive cases).
//   - Validation / argument errors → exit code 1.
//   - Unhandled errors → exit code 99 (rare; bug class).

import { Command } from 'commander'
import { runInit } from './commands/init.js'
import { formatStatusSummary, runStatus } from './commands/status.js'
import { runLogs } from './commands/logs.js'
import { runServe } from './commands/serve.js'
import { runDestroy } from './commands/destroy.js'
import { formatDoctorReport, runDoctor } from './commands/doctor.js'
import { runUninstall } from './commands/uninstall.js'
import { formatMigrateResult, runMigrateToTracing } from './commands/migrate-to-tracing.js'
import {
  formatMigrateFromIntentMirrorResult,
  runMigrateFromIntentMirror,
} from './commands/migrate-from-intent-mirror.js'
import { runHooksList, runHooksSync, runHooksToggle, runHooksRemove } from './commands/hooks.js'
import {
  runProviderList,
  runProviderUse,
  runProviderAdd,
  runProviderRemove,
} from './commands/providers.js'

export const CLI_VERSION = '0.3.0-rc1'
const DEFAULT_ORIGIN = process.env['CCM_SERVER_URL'] ?? 'http://127.0.0.1:3456'

/** Build the commander program. Exported so tests can drive subcommands. */
export function buildProgram(): Command {
  const program = new Command()
  program
    .name('ccm')
    .description('Claude Code Manager — observability + control plane for Claude Code')
    .version(CLI_VERSION)

  program
    .command('init')
    .description('Initialise CCM in the current home directory (idempotent).')
    .option(
      '--scope <scope>',
      "Settings scope to merge hooks into ('user' | 'project' | 'local')",
      'user',
    )
    .action(async (opts: { scope?: string }) => {
      try {
        const result = await runInit({ scope: parseScope(opts.scope) })
        printInitResult(result)
      } catch (err) {
        handleFatalError(err)
      }
    })

  program
    .command('serve')
    .description('Start the CCM control-plane server (foreground by default).')
    .option('--daemon', 'Detach and run as a background process.', false)
    .option('--port <port>', 'TCP port (default 3456 / CCM_PORT env).')
    .option('--host <host>', 'Bind host (default 127.0.0.1 / CCM_HOST env).')
    .option('--__daemon-child', 'INTERNAL — used by --daemon to mark the spawned child.', false)
    .action(
      async (opts: { daemon?: boolean; port?: string; host?: string; __daemonChild?: boolean }) => {
        try {
          const serveOpts: Parameters<typeof runServe>[0] = {}
          if (opts.daemon !== undefined) serveOpts.daemon = opts.daemon
          if (opts.host !== undefined) serveOpts.host = opts.host
          if (opts.port !== undefined) serveOpts.port = Number(opts.port)
          if (opts.__daemonChild !== undefined) serveOpts.__daemonChild = opts.__daemonChild
          const result = await runServe(serveOpts)
          if (result.mode === 'daemon-parent') {
            process.stdout.write(`ccm serve: daemon started (PID ${result.pid})\n`)
            process.exit(0)
          }
          // Foreground / daemon-child: process stays alive via Bun.serve.
        } catch (err) {
          handleFatalError(err)
        }
      },
    )

  program
    .command('status')
    .description('Print a CCM health snapshot.')
    .option('--origin <url>', 'Server origin to probe.', 'http://127.0.0.1:3456')
    .action(async (opts: { origin?: string }) => {
      try {
        const statusOpts: Parameters<typeof runStatus>[0] = {}
        if (opts.origin !== undefined) statusOpts.origin = opts.origin
        const report = await runStatus(statusOpts)
        process.stdout.write(formatStatusSummary(report))
        process.exit(report.serverUp && report.authTokenPresent && report.settingsValid ? 0 : 1)
      } catch (err) {
        handleFatalError(err)
      }
    })

  program
    .command('logs')
    .description('Tail the CCM server logs.')
    .option('--tail <n>', 'Number of lines to print.', '100')
    .option('--error', 'Show only level≥50 entries.', false)
    .option('--json', 'Emit raw JSON lines instead of pretty-printed.', false)
    .action(async (opts: { tail?: string; error?: boolean; json?: boolean }) => {
      try {
        const logsOpts: Parameters<typeof runLogs>[0] = {}
        if (opts.tail !== undefined) logsOpts.tail = Number(opts.tail)
        if (opts.error !== undefined) logsOpts.error = opts.error
        if (opts.json !== undefined) logsOpts.json = opts.json
        await runLogs(logsOpts)
      } catch (err) {
        handleFatalError(err)
      }
    })

  program
    .command('uninstall')
    .description('Remove CCM hook entries from settings.json (preserves data).')
    .option('--scope <scope>', "Limit to one scope ('user' | 'project' | 'local').")
    .option('--all-projects', 'Walk $HOME for project-scope settings files.', false)
    .action(async (opts: { scope?: string; allProjects?: boolean }) => {
      try {
        const uninstallOpts: Parameters<typeof runUninstall>[0] = {}
        if (opts.scope !== undefined) {
          if (opts.scope !== 'user' && opts.scope !== 'project' && opts.scope !== 'local') {
            throw new Error(`invalid --scope: '${opts.scope}'`)
          }
          uninstallOpts.scope = opts.scope
        }
        if (opts.allProjects !== undefined) uninstallOpts.allProjects = opts.allProjects
        const result = await runUninstall(uninstallOpts)
        for (const t of result.touched) {
          process.stdout.write(`removed ${t.removedHooks} hook(s) from ${t.path} (${t.scope})\n`)
        }
        for (const e of result.errors) {
          process.stderr.write(`error: ${e.path}: ${e.reason}\n`)
        }
        process.exit(result.errors.length > 0 ? 2 : 0)
      } catch (err) {
        handleFatalError(err)
      }
    })

  program
    .command('destroy')
    .description('Uninstall + rm -rf ~/.ccm. Requires typed confirmation or --yes.')
    .option('--yes', 'Skip the typed-confirmation prompt (still warns + sleeps in TTY).', false)
    .action(async (opts: { yes?: boolean }) => {
      try {
        const destroyOpts: Parameters<typeof runDestroy>[0] = {}
        if (opts.yes !== undefined) destroyOpts.yes = opts.yes
        // Print pre-destroy summary BEFORE waiting for confirmation, so the
        // user knows what they're about to lose.
        process.stdout.write(
          'ccm destroy: this will remove ~/.ccm/ and ALL local CCM data.\n' +
            (opts.yes ? '' : `Type 'destroy ccm' to confirm: `),
        )
        const result = await runDestroy(destroyOpts)
        if (result.cancelled === 'no_confirm') {
          process.exit(1)
        }
        process.stdout.write(
          `\n` +
            `destroyed ${result.removedRoot}\n` +
            `  sessions: ${result.summary.sessions}\n` +
            `  plans:    ${result.summary.plans}\n` +
            `  backups:  ${result.summary.backups}\n` +
            `  hooks removed: ${result.uninstall.touched.reduce((n, t) => n + t.removedHooks, 0)}\n`,
        )
        process.exit(0)
      } catch (err) {
        handleFatalError(err)
      }
    })

  program
    .command('migrate-to-tracing')
    .description(
      'Migrate v0.1.x hook-based install to v0.2.0 JSONL-canonical tracing (idempotent).',
    )
    .option('--wipe-db', 'Wipe ccm.db after backup (recommended for clean state).', false)
    .option('--keep-legacy', 'Keep legacy hook-derived DB rows (default behaviour).', false)
    .option('--dry-run', 'Show what would happen without doing it.', false)
    .option('-y, --yes', 'Skip confirmation prompts.', false)
    .action(
      async (opts: { wipeDb?: boolean; keepLegacy?: boolean; dryRun?: boolean; yes?: boolean }) => {
        try {
          const migrateOpts: Parameters<typeof runMigrateToTracing>[0] = {}
          if (opts.wipeDb) migrateOpts.wipeDb = opts.wipeDb
          if (opts.keepLegacy) migrateOpts.keepLegacy = opts.keepLegacy
          if (opts.dryRun) migrateOpts.dryRun = opts.dryRun
          if (opts.yes) migrateOpts.yes = opts.yes
          const result = await runMigrateToTracing(migrateOpts)
          process.stdout.write(formatMigrateResult(result))
          process.exit(0)
        } catch (err) {
          handleFatalError(err)
        }
      },
    )

  program
    .command('doctor')
    .description('Self-diagnose CCM install health.')
    .option('--json', 'Emit machine-readable DoctorReport JSON.', false)
    .action(async (opts: { json?: boolean }) => {
      try {
        const report = await runDoctor({})
        if (opts.json) {
          process.stdout.write(JSON.stringify(report, null, 2) + '\n')
        } else {
          process.stdout.write(formatDoctorReport(report))
        }
        process.exit(report.exitCode)
      } catch (err) {
        handleFatalError(err)
      }
    })

  // ── hooks parent command (Sprint 9 T9-5) ────────────────────────────────
  const hooks = program.command('hooks').description('Manage CCM hook definitions and instances.')

  hooks
    .command('list')
    .description('List installed hook instances.')
    .option('--scope <scope>', "Scope to query: 'global', 'project', or 'all'.", 'global')
    .option('--origin <url>', 'Server origin.', DEFAULT_ORIGIN)
    .action(async (opts: { scope?: string; origin?: string }) => {
      try {
        const scope =
          opts.scope === 'all' || opts.scope === 'project' || opts.scope === 'global'
            ? opts.scope
            : ('global' as const)
        const listOpts: Parameters<typeof runHooksList>[0] = { scope }
        if (opts.origin) listOpts.origin = opts.origin
        await runHooksList(listOpts)
      } catch (err) {
        handleFatalError(err)
      }
    })

  hooks
    .command('remove <id>')
    .description('Remove a hook instance by id or name.')
    .option('--scope <scope>', "Scope: 'global' or 'project'.", 'global')
    .option('--yes', 'Skip confirmation prompt.', false)
    .option('--origin <url>', 'Server origin.', DEFAULT_ORIGIN)
    .action(async (id: string, opts: { scope?: string; yes?: boolean; origin?: string }) => {
      try {
        const scope = opts.scope === 'project' ? 'project' : ('global' as const)
        const removeOpts: Parameters<typeof runHooksRemove>[1] = { scope }
        if (opts.yes) removeOpts.yes = opts.yes
        if (opts.origin) removeOpts.origin = opts.origin
        await runHooksRemove(id, removeOpts)
      } catch (err) {
        handleFatalError(err)
      }
    })

  hooks
    .command('enable <id>')
    .description('Enable a hook instance by id or name.')
    .option('--origin <url>', 'Server origin.', DEFAULT_ORIGIN)
    .action(async (id: string, opts: { origin?: string }) => {
      try {
        const toggleOpts: Parameters<typeof runHooksToggle>[2] = {}
        if (opts.origin) toggleOpts.origin = opts.origin
        await runHooksToggle(id, true, toggleOpts)
      } catch (err) {
        handleFatalError(err)
      }
    })

  hooks
    .command('disable <id>')
    .description('Disable a hook instance by id or name.')
    .option('--origin <url>', 'Server origin.', DEFAULT_ORIGIN)
    .action(async (id: string, opts: { origin?: string }) => {
      try {
        const toggleOpts: Parameters<typeof runHooksToggle>[2] = {}
        if (opts.origin) toggleOpts.origin = opts.origin
        await runHooksToggle(id, false, toggleOpts)
      } catch (err) {
        handleFatalError(err)
      }
    })

  hooks
    .command('sync')
    .description('Sync hooks between DB and settings.json.')
    .option('--direction <dir>', "'db-to-file' or 'file-to-db'.", 'db-to-file')
    .option('--scope <scope>', "'global' or 'project'.", 'global')
    .option('--origin <url>', 'Server origin.', DEFAULT_ORIGIN)
    .action(async (opts: { direction?: string; scope?: string; origin?: string }) => {
      try {
        const direction = opts.direction === 'file-to-db' ? 'file-to-db' : ('db-to-file' as const)
        const scope = opts.scope === 'project' ? 'project' : ('global' as const)
        const syncOpts: Parameters<typeof runHooksSync>[0] = { direction, scope }
        if (opts.origin) syncOpts.origin = opts.origin
        await runHooksSync(syncOpts)
      } catch (err) {
        handleFatalError(err)
      }
    })

  // ── migrate --from intent-mirror (Sprint 14 T14-5) ─────────────────────
  program
    .command('migrate')
    .description('Migrate data from another tool into CCM.')
    .requiredOption('--from <source>', "Source tool ('intent-mirror').")
    .option('--source <path>', 'Override source DB path.')
    .option('--dry-run', 'Show what would be imported without writing.', false)
    .action(async (opts: { from: string; source?: string; dryRun?: boolean }) => {
      try {
        if (opts.from !== 'intent-mirror') {
          process.stderr.write(
            `ccm migrate: unknown source '${opts.from}'. Supported: intent-mirror\n`,
          )
          process.exit(1)
        }
        const migrateOpts: Parameters<typeof runMigrateFromIntentMirror>[0] = {}
        if (opts.source) migrateOpts.sourcePath = opts.source
        if (opts.dryRun) migrateOpts.dryRun = opts.dryRun
        const result = await runMigrateFromIntentMirror(migrateOpts)
        process.stdout.write(formatMigrateFromIntentMirrorResult(result))
        process.exit(0)
      } catch (err) {
        handleFatalError(err)
      }
    })

  // ── provider parent command (Sprint 13B T13B-5) ─────────────────────────
  const provider = program
    .command('provider')
    .description('Manage provider profiles (Anthropic, Bedrock, custom).')

  provider
    .command('list')
    .description('List all provider profiles.')
    .option('--scope <scope>', "Filter by scope ('global' or 'project').")
    .option('--origin <url>', 'Server origin.', DEFAULT_ORIGIN)
    .action(async (opts: { scope?: string; origin?: string }) => {
      try {
        const listOpts: Parameters<typeof runProviderList>[0] = {}
        if (opts.scope === 'global' || opts.scope === 'project') listOpts.scope = opts.scope
        if (opts.origin) listOpts.origin = opts.origin
        await runProviderList(listOpts)
      } catch (err) {
        handleFatalError(err)
      }
    })

  provider
    .command('use <name>')
    .description('Activate a provider profile by name or id. Writes env to settings.json.')
    .option('--origin <url>', 'Server origin.', DEFAULT_ORIGIN)
    .action(async (name: string, opts: { origin?: string }) => {
      try {
        const useOpts: Parameters<typeof runProviderUse>[1] = {}
        if (opts.origin) useOpts.origin = opts.origin
        await runProviderUse(name, useOpts)
      } catch (err) {
        handleFatalError(err)
      }
    })

  provider
    .command('add')
    .description('Add a new provider profile (interactive wizard).')
    .option('--origin <url>', 'Server origin.', DEFAULT_ORIGIN)
    .action(async (opts: { origin?: string }) => {
      try {
        const addOpts: Parameters<typeof runProviderAdd>[0] = {}
        if (opts.origin) addOpts.origin = opts.origin
        await runProviderAdd(addOpts)
      } catch (err) {
        handleFatalError(err)
      }
    })

  provider
    .command('remove <name>')
    .description('Remove a provider profile by name or id.')
    .option('--force', 'Skip confirmation prompt.', false)
    .option('--origin <url>', 'Server origin.', DEFAULT_ORIGIN)
    .action(async (name: string, opts: { force?: boolean; origin?: string }) => {
      try {
        const removeOpts: Parameters<typeof runProviderRemove>[1] = {}
        if (opts.force) removeOpts.force = opts.force
        if (opts.origin) removeOpts.origin = opts.origin
        await runProviderRemove(name, removeOpts)
      } catch (err) {
        handleFatalError(err)
      }
    })

  return program
}

function parseScope(raw: string | undefined): 'user' | 'project' | 'local' {
  const v = raw ?? 'user'
  if (v === 'user' || v === 'project' || v === 'local') return v
  throw new Error(`invalid --scope: '${v}' (expected one of: user, project, local)`)
}

function printInitResult(result: Awaited<ReturnType<typeof runInit>>): void {
  process.stdout.write(
    [
      `ccm init complete (${result.firstRun ? 'first run' : 're-run, idempotent'})`,
      `  data dir:        ${result.dataDir}`,
      `  scopes touched:  ${result.scopesTouched.join(', ')}`,
      `  hook scripts:    ${result.hookScriptPaths.length} planned (will be generated by Sprint 5 T29)`,
      `  plugin:          ${result.plugin.filesCreated.length} created, ${result.plugin.filesPreserved.length} preserved`,
      `  auth token:      ${maskToken(result.authToken)}`,
      '',
    ].join('\n'),
  )
}

function maskToken(token: string): string {
  if (token.length <= 8) return '****'
  return `${token.slice(0, 4)}...${token.slice(-4)}`
}

function handleFatalError(err: unknown): never {
  const message = err instanceof Error ? err.message : String(err)
  if (isPermissionError(err)) {
    process.stderr.write(`ccm init: cannot write to ~/.claude — check permissions (${message})\n`)
    process.exit(2)
  }
  process.stderr.write(`ccm init: failed: ${message}\n`)
  process.exit(1)
}

function isPermissionError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false
  const code = (err as { code?: unknown }).code
  return code === 'EACCES' || code === 'EPERM'
}
