/**
 * Sprint 23 T23-1 — Status Line Config Manager.
 *
 * REUSES Sprint 3 settings reader/writer (ADR-007 compliant IO).
 * Pattern parallel to Sprint 22 plugins/manager.ts, but simpler:
 * statusLine is a SINGLE config object, not a map of entries.
 *
 * Real format in ~/.claude/settings.json:
 *   statusLine: { type: 'command', command: 'npx -y ccstatusline@latest', padding: 0 }
 *
 * statusLine is a KNOWN field in KNOWN_FIELD_LIST.
 * Write via `known:` (not `unknownFields:`) to take precedence over existing known value.
 * Zod schema: all fields optional, so validation passes for any well-formed object.
 *
 * DELETE semantics: sets statusLine = {type:'none'} (clears command but preserves field).
 * Does NOT remove the key from settings.json entirely.
 */

import { readSettingsJson } from '../settings/reader.js'
import { writeSettingsJson } from '../settings/writer.js'

// ─── Types ────────────────────────────────────────────────────────────────────

export type StatusLineConfig =
  | { type: 'command'; command: string; padding?: number }
  | { type: 'none' }

export interface StatusLineManagerOpts {
  cwd?: string
  home?: string
}

// ─── Read helper ──────────────────────────────────────────────────────────────

/**
 * Read the current statusLine config from settings.json.
 * Returns null if statusLine key is absent or not an object.
 */
export async function getStatusLine(
  scope: 'user' | 'project',
  opts: StatusLineManagerOpts = {},
): Promise<StatusLineConfig | null> {
  const result = await readSettingsJson(scope, opts)
  // statusLine is a KNOWN field — read from known bucket
  const raw = result.known?.['statusLine'] ?? result.unknown?.['statusLine']
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  const type = r['type']
  if (type === 'none') return { type: 'none' }
  if (type === 'command') {
    const command = r['command']
    if (typeof command !== 'string' || command.length === 0) return null
    const config: StatusLineConfig = { type: 'command', command }
    if (typeof r['padding'] === 'number') config.padding = r['padding']
    return config
  }
  return null
}

// ─── Write ────────────────────────────────────────────────────────────────────

/**
 * Write statusLine config to settings.json.
 * ADR-007: other settings keys (model, theme, mcpServers, enabledPlugins, etc.)
 * are preserved by the Sprint 3 writer's unknown-keys-safe merge logic.
 *
 * Uses `known:` so our value takes precedence over the existing known field value.
 * Zod schema allows all-optional fields so validation passes for any valid object.
 */
export async function setStatusLine(
  scope: 'user' | 'project',
  config: StatusLineConfig,
  opts: StatusLineManagerOpts = {},
): Promise<StatusLineConfig> {
  const rawConfig: Record<string, unknown> = { type: config.type }
  if (config.type === 'command') {
    rawConfig['command'] = config.command
    if (config.padding !== undefined) rawConfig['padding'] = config.padding
  }
  const writeOpts: Parameters<typeof writeSettingsJson>[2] = { noBackup: true }
  if (opts.cwd !== undefined) writeOpts.cwd = opts.cwd
  if (opts.home !== undefined) writeOpts.home = opts.home
  await writeSettingsJson(scope, { known: { statusLine: rawConfig } }, writeOpts)
  return config
}

/**
 * Clear statusLine — sets it to {type:'none'}.
 * Does NOT remove the key from settings.json (preserves discriminated union shape).
 */
export async function clearStatusLine(
  scope: 'user' | 'project',
  opts: StatusLineManagerOpts = {},
): Promise<void> {
  await setStatusLine(scope, { type: 'none' }, opts)
}
