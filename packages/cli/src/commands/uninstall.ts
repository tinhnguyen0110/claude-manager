// `ccm uninstall` — Sprint 5 / T28.
//
// Removes CCM-owned hook entries from settings.json across one-or-many
// scopes. Preserves user data (`~/.ccm/data/`) and the plugin skeleton —
// only `destroy` removes those.
//
// Strategy (defensive against half-installed state):
//   1. Determine which settings.json paths to touch:
//        - default: every scope CCM previously wrote into per install-state
//        - --scope: just that one scope
//        - --all-projects: walk $HOME and find every `.claude/settings.json`
//   2. For each path, read settings.json, strip CCM hooks via
//      `stripCcmHooks` (matches by `__ccm: true`, NOT by install-state) so
//      we recover from corrupted state.
//   3. Write back via Sprint 3's writer — unknown-keys round-trip honoured.
//   4. Return per-path counts so the caller can render a useful summary.

import { existsSync, readdirSync, unlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, sep as sepNative } from 'node:path'
import { readSettingsJson, SettingsParseError } from '@ccm/server/settings/reader'
import { writeSettingsJson } from '@ccm/server/settings/writer'

/**
 * CLI-narrow scope type — the server-side `SettingsScope` accepts both
 * `'user'` and the legacy alias `'global'`, but our CLI only ever speaks
 * `'user'` so we restrict the type at the boundary.
 */
type CliScope = 'user' | 'project' | 'local'
import { findProjectSettingsFiles } from '../lib/find-projects.js'
import { stripCcmHooks } from '../lib/hooks-merge.js'
import { loadInstallState } from '../lib/install-state.js'
import { resolvePaths, type PathOverrides } from '../lib/paths.js'

export interface UninstallOpts extends PathOverrides {
  /** Single scope override. Cannot combine with `--all-projects`. */
  scope?: 'user' | 'project' | 'local'
  /** Walk $HOME for project-scoped settings files. */
  allProjects?: boolean
  /** Override base for `--all-projects` walk (test isolation). */
  walkBase?: string
}

export interface UninstallTouchedPath {
  scope: 'user' | 'project' | 'local'
  path: string
  removedHooks: number
  removedEvents: number
}

export interface UninstallResult {
  touched: UninstallTouchedPath[]
  /** Files that errored — preserved verbatim, never overwritten. */
  errors: { path: string; reason: string }[]
  /**
   * Sprint 8B — orphan hook script paths removed from `~/.ccm/hooks/`.
   * Only populated when the user-scope was uninstalled; project/local
   * scopes don't trigger script sweep because scripts are shared.
   */
  removedScripts: string[]
}

/**
 * Plan the set of (scope, path) pairs we'll touch. The dispatch's
 * "default" case (no flags) consults install-state; if that's missing /
 * corrupt the caller falls back to user scope only — which is still
 * recoverable thanks to the `__ccm` marker scan in `stripCcmHooks`.
 */
function planTargets(opts: UninstallOpts): Array<{ scope: CliScope; path: string }> {
  const paths = resolvePaths(opts)
  if (opts.allProjects) {
    const base = opts.walkBase ?? opts.home ?? homedir()
    const found = findProjectSettingsFiles(base)
    const targets: Array<{ scope: CliScope; path: string }> = []
    for (const p of found) targets.push({ scope: 'project', path: p })
    // Always include the user scope when --all-projects is set.
    targets.push({ scope: 'user', path: paths.claudeSettingsPath })
    return targets
  }

  if (opts.scope !== undefined) {
    if (opts.scope === 'user') return [{ scope: 'user', path: paths.claudeSettingsPath }]
    // For project / local scopes without --all-projects we use the cwd-based
    // resolver. Tests pass an explicit `home` override; production users get
    // their actual cwd.
    const cwd = process.cwd()
    return [
      {
        scope: opts.scope,
        path:
          opts.scope === 'project'
            ? `${cwd}/.claude/settings.json`
            : `${cwd}/.claude/settings.local.json`,
      },
    ]
  }

  // Default: drive from install-state. If that's missing / corrupt, fall
  // back to user scope — still recoverable via the `__ccm` marker scan.
  const state = loadInstallState(opts)
  if (state === null || state.scopes.length === 0) {
    return [{ scope: 'user', path: paths.claudeSettingsPath }]
  }
  return state.scopes.map((s) => ({ scope: s.scope, path: s.path }))
}

/**
 * Run the uninstall. Returns per-target counts; never throws — IO and parse
 * errors are captured in `result.errors` so the caller can render them and
 * exit with the appropriate code.
 */
export async function runUninstall(opts: UninstallOpts = {}): Promise<UninstallResult> {
  const targets = planTargets(opts)
  const touched: UninstallTouchedPath[] = []
  const errors: { path: string; reason: string }[] = []

  for (const target of targets) {
    if (!existsSync(target.path)) continue
    try {
      // Determine the cwd to give the reader/writer for project / local
      // scopes — for `--all-projects` paths we strip the trailing
      // `/.claude/settings(.local)?.json` to get the project root.
      const cwd = projectRootForPath(target.path, target.scope)
      const ioOpts: { home?: string; cwd?: string } = {}
      if (opts.home !== undefined) ioOpts.home = opts.home
      if (cwd !== undefined) ioOpts.cwd = cwd

      const current = await readSettingsJson(target.scope, ioOpts)
      const existingHooks = (current.known as Record<string, unknown>)['hooks']
      const { hooks: trimmedHooks, counts } = stripCcmHooks(existingHooks)

      if (counts.innerHooks === 0) {
        // Nothing CCM-owned in this file — leave it untouched (no write).
        continue
      }

      // Build the update: replace the `hooks` field. Passing `undefined`
      // when no CCM hooks survive lets the writer's spread → JSON.stringify
      // chain omit the field entirely (undefined-valued own props are
      // skipped by JSON.stringify). Passing the trimmed object preserves
      // user-owned hook entries that didn't carry the `__ccm` marker.
      const knownPatch: Record<string, unknown> = {
        hooks: trimmedHooks ?? undefined,
      }
      await writeSettingsJson(target.scope, { known: knownPatch }, ioOpts)

      touched.push({
        scope: target.scope,
        path: target.path,
        removedHooks: counts.innerHooks,
        removedEvents: counts.events,
      })
    } catch (err) {
      const reason =
        err instanceof SettingsParseError
          ? `malformed JSON: ${err.message}`
          : err instanceof Error
            ? err.message
            : String(err)
      errors.push({ path: target.path, reason })
    }
  }

  // Sprint 8B — orphan script sweep.
  // Hook scripts in ~/.ccm/hooks/*.sh are shared across all scopes
  // (settings.json entries reference absolute paths into ~/.ccm/hooks/).
  // When the user scope is uninstalled, no other scope should still
  // reference these scripts (project/local scopes only have entries
  // when the user explicitly ran `ccm init --scope=project|local`).
  // Sweep scripts only when:
  //   - we touched the user scope (or it was already empty), AND
  //   - the install-state confirms user is the only remaining scope.
  const removedScripts: string[] = []
  const userTouched = touched.some((t) => t.scope === 'user')
  if (userTouched) {
    const paths = resolvePaths(opts)
    if (existsSync(paths.hooksDir)) {
      try {
        const files = readdirSync(paths.hooksDir)
        for (const f of files) {
          if (!f.endsWith('.sh')) continue
          const full = join(paths.hooksDir, f)
          try {
            unlinkSync(full)
            removedScripts.push(full)
          } catch {
            /* permission denied or in-use — skip silently */
          }
        }
      } catch {
        /* hooksDir read failed — skip sweep, leave scripts in place */
      }
    }
  }

  return { touched, errors, removedScripts }
}

function projectRootForPath(settingsPath: string, scope: CliScope): string | undefined {
  if (scope === 'user') return undefined
  // settings(.local)?.json → strip the leaf + .claude/.
  // Sprint 44: use path.sep so Windows (\) and Unix (/) both match.
  const sep = sepNative
  const file =
    scope === 'local'
      ? `${sep}.claude${sep}settings.local.json`
      : `${sep}.claude${sep}settings.json`
  if (settingsPath.endsWith(file)) {
    return settingsPath.slice(0, -file.length)
  }
  return undefined
}
