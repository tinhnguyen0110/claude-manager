// Install-state tracking — Sprint 5 / T26.
//
// `~/.ccm/data/install-state.json` records what `ccm init` did so later
// commands (uninstall, doctor, repair) can reverse or verify each step.
// Schema version 1; future migrations bump `version`.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { resolvePaths, type PathOverrides } from './paths.js'

export interface InstallStateScopeEntry {
  /** Settings scope this entry mutates — see Sprint 3 SettingsScope. */
  scope: 'user' | 'project' | 'local'
  /** Resolved settings.json path at install time. */
  path: string
  /** Hook event names CCM installed under this scope. */
  hooks: string[]
}

export interface InstallState {
  version: 1
  installedAt: number
  scopes: InstallStateScopeEntry[]
  pluginInstalled: boolean
}

const FILE_MODE = 0o600

export function loadInstallState(opts: PathOverrides = {}): InstallState | null {
  const paths = resolvePaths(opts)
  let raw: string
  try {
    raw = readFileSync(paths.installStatePath, 'utf-8')
  } catch (err) {
    if (isNotFound(err)) return null
    throw err
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    // Corrupt JSON → treat as absent so re-running init self-heals.
    return null
  }
  if (!isInstallState(parsed)) {
    // Wrong shape → also treat as absent.
    return null
  }
  return parsed
}

export function saveInstallState(state: InstallState, opts: PathOverrides = {}): void {
  const paths = resolvePaths(opts)
  mkdirSync(dirname(paths.installStatePath), { recursive: true, mode: 0o700 })
  // Stable formatting + trailing newline so byte-identical re-runs produce
  // byte-identical output (the dispatch's idempotency contract).
  const json = JSON.stringify(sortState(state), null, 2) + '\n'
  writeFileSync(paths.installStatePath, json, { encoding: 'utf-8', mode: FILE_MODE })
}

function sortState(state: InstallState): InstallState {
  return {
    ...state,
    scopes: [...state.scopes]
      .map((s) => ({ ...s, hooks: [...s.hooks].sort() }))
      .sort((a, b) => a.scope.localeCompare(b.scope)),
  }
}

function isInstallState(value: unknown): value is InstallState {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    v['version'] === 1 &&
    typeof v['installedAt'] === 'number' &&
    Array.isArray(v['scopes']) &&
    typeof v['pluginInstalled'] === 'boolean'
  )
}

function isNotFound(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: unknown }).code === 'ENOENT'
  )
}
