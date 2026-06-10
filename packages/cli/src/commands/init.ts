// `ccm init` — Sprint 5 / T26.
//
// Idempotent first-run setup. Lays down ~/.ccm/, generates an auth token,
// copies the plugin skeleton, plans the hook scripts T29 will install, and
// merges hook entries into ~/.claude/settings.json via Sprint 3's
// unknown-keys-safe writer.
//
// Re-runs are byte-stable: every output (auth token, install-state.json,
// settings.json) is identical to the previous run if no external state
// changed. The dispatch's "5× idempotent" requirement is enforced by tests.

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { writeSettingsJson } from '@ccm/server/settings/writer'
import { readSettingsJson } from '@ccm/server/settings/reader'
import { ensureAuthToken } from '../lib/auth-token.js'
import { CCM_HOOK_EVENTS, type CcmHookEvent } from '../lib/hook-events.js'
import { generateHookScripts } from '../lib/hook-templates.js'
import { loadInstallState, saveInstallState, type InstallState } from '../lib/install-state.js'
import { resolvePaths, type PathOverrides } from '../lib/paths.js'
import { ensurePluginSkeleton, type PluginSkeletonResult } from '../lib/plugin-skeleton.js'

export type SettingsScope = 'user' | 'project' | 'local'

// `CCM_HOOK_EVENTS` lives in `../lib/hook-events.ts` so non-init callers
// (template renderer, doctor) can import it without pulling init.
export { CCM_HOOK_EVENTS, type CcmHookEvent }

export interface InitOpts extends PathOverrides {
  /** Target settings scope. Defaults to `'user'` (the canonical name). */
  scope?: SettingsScope
}

export interface InitResult {
  dataDir: string
  authToken: string
  scopesTouched: SettingsScope[]
  hookScriptPaths: string[]
  /** Plugin skeleton outcome — useful for tester verification. */
  plugin: PluginSkeletonResult
  /** True when this was the first init (no prior install-state). */
  firstRun: boolean
}

/**
 * Hook entries we write into Claude Code's settings.json. The shape mirrors
 * Claude Code's documented hook schema: `{[Event]: [{matcher, hooks: [{type,
 * command}]}]}`. All matchers are `.*` for v1 — finer matching is a future
 * sprint concern.
 *
 * Sprint 44B: extension matches platform — `.ps1` on Windows native (Claude
 * Code dispatches via `powershell.exe -File <path>`), `.sh` everywhere else.
 */
function buildHookEntries(hooksDir: string): Record<string, unknown> {
  const ext = process.platform === 'win32' ? 'ps1' : 'sh'
  const entries: Record<string, unknown> = {}
  for (const event of CCM_HOOK_EVENTS) {
    const scriptPath = join(hooksDir, `${event}.${ext}`)
    // On Windows, Claude Code needs to spawn PowerShell explicitly so .ps1
    // execution policy doesn't block. Build a wrapped command for that case.
    const command =
      process.platform === 'win32'
        ? `powershell.exe -ExecutionPolicy Bypass -File "${scriptPath}"`
        : scriptPath
    entries[event] = [
      {
        matcher: '.*',
        hooks: [
          {
            type: 'command',
            command,
            // Marker so a future `uninstall` command can identify rows we own.
            __ccm: true,
          },
        ],
      },
    ]
  }
  return entries
}

/** Programmatic entry point. CLI wrappers (commander) delegate here. */
export async function runInit(opts: InitOpts = {}): Promise<InitResult> {
  const paths = resolvePaths(opts)
  const scope: SettingsScope = opts.scope ?? 'user'

  // 1. Create the directory tree under ~/.ccm/. mkdir(recursive) is idempotent
  //    so a stale install from an earlier sprint won't fail.
  mkdirSync(paths.ccmRoot, { recursive: true, mode: 0o700 })
  mkdirSync(paths.dataDir, { recursive: true, mode: 0o700 })
  mkdirSync(paths.hooksDir, { recursive: true, mode: 0o755 })
  // ~/.claude must exist before settings writes; create with 0o700 if absent.
  // (Default homedir-Claude install does this too.)
  mkdirSync(paths.claudeDir, { recursive: true, mode: 0o700 })

  // 2. Auth token — generate-or-read.
  const authToken = ensureAuthToken(opts)

  // 3. Plugin skeleton — non-destructive copy.
  const plugin = ensurePluginSkeleton(paths.pluginDir)

  // 4. Settings.json merge via Sprint 3 writer (unknown-keys-safe).
  //    The writer reads the existing file, merges our update, and writes
  //    back — so any unknown user-set keys round-trip verbatim.
  const hookEntries = buildHookEntries(paths.hooksDir)
  const writeOpts: { home?: string; cwd?: string } = {}
  if (opts.home !== undefined) writeOpts.home = opts.home
  if (opts.dataDir !== undefined) {
    // dataDir doesn't influence settings paths; pass nothing extra here.
  }
  // Sprint 16 T16-5 + T16-debt-3 (ADR-007 deep-merge fix):
  // Auto-register CCM MCP server in settings.json mcpServers.
  // CRITICAL: must NOT overwrite existing mcpServers entries (other tools).
  // Fix: read existing mcpServers, deep-merge {ccm:...} into it, write merged.
  const mcpPort = process.env['CCM_PORT'] ?? '3456'
  const ccmMcpEntry = {
    type: 'http',
    url: `http://127.0.0.1:${mcpPort}/mcp`,
  }
  // Read existing settings to get current mcpServers (may have other entries)
  let existingMcpServers: Record<string, unknown> = {}
  try {
    const currentSettings = await readSettingsJson(scope, writeOpts)
    const existing = currentSettings.unknown?.['mcpServers']
    if (typeof existing === 'object' && existing !== null && !Array.isArray(existing)) {
      existingMcpServers = { ...(existing as Record<string, unknown>) }
    }
  } catch {
    // Settings file may not exist yet — start with empty mcpServers
  }
  // Deep-merge: add/update only the 'ccm' key, preserve all other entries
  const mergedMcpServers = { ...existingMcpServers, ccm: ccmMcpEntry }
  await writeSettingsJson(
    scope,
    { known: { hooks: hookEntries }, unknownFields: { mcpServers: mergedMcpServers } },
    writeOpts,
  )

  // 5. Materialise the hook scripts (T29). All 9 events get a tier-2
  //    tracing script that POSTs to the CCM server's matching receiver,
  //    fail-safe per ADR-003.
  const generation = generateHookScripts({ authToken, ...opts })
  const hookScriptPaths = generation.scriptPaths

  // 6. Update install-state.
  const prior = loadInstallState(opts)
  const firstRun = prior === null
  const state: InstallState = {
    version: 1,
    installedAt: prior?.installedAt ?? Date.now(),
    scopes: [
      {
        scope,
        path: paths.claudeSettingsPath,
        hooks: [...CCM_HOOK_EVENTS],
      },
    ],
    pluginInstalled: true,
  }
  saveInstallState(state, opts)

  return {
    dataDir: paths.dataDir,
    authToken,
    scopesTouched: [scope],
    hookScriptPaths,
    plugin,
    firstRun,
  }
}
