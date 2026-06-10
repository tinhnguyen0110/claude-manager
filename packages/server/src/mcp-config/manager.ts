/**
 * Sprint 21 T21-1 — MCP Server Manager.
 *
 * REUSES existing Sprint 3 settings reader/writer (ADR-007 compliant IO).
 * Does NOT do file IO directly — delegates entirely to readSettingsJson + writeSettingsJson.
 *
 * ADR-007 deep-merge for mcpServers:
 *   - The Sprint 3 writer does SHALLOW merge at the top level (unknownFields[key] replaces
 *     the whole key). For mcpServers, we must read → modify the entry map → write the
 *     ENTIRE merged map. This is exactly the Sprint 16 T16-debt-3 pattern (init.ts).
 *   - This ensures other mcpServers entries survive each PUT/DELETE.
 *   - Other settings keys (model, theme, hooks, etc.) are preserved by the writer's
 *     existing unknown-keys-safe merge logic.
 *
 * Reserved name: 'ccm' (case-insensitive) — the Sprint 16 auto-registered CCM entry.
 * Deleting it would unregister our own MCP server from Claude Code's config.
 */

import { readSettingsJson } from '../settings/reader.js'
import { writeSettingsJson } from '../settings/writer.js'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface McpServerConfig {
  type: 'stdio' | 'http' | 'sse'
  /** Required when type = 'stdio' */
  command?: string
  /** Optional args for stdio servers */
  args?: string[]
  /** Optional env vars for stdio servers */
  env?: Record<string, string>
  /** Required when type = 'http' or 'sse' */
  url?: string
}

export interface McpServerEntry extends McpServerConfig {
  scope: 'user' | 'project'
  name: string
}

export interface McpManagerOpts {
  /** Project cwd — used for 'project' scope settings.json path */
  cwd?: string
  /** Home dir — used for 'user' scope settings.json path */
  home?: string
}

// Name validation — same pattern as Sprints 19/20 agents + skills.
const SAFE_NAME_RE = /^[a-zA-Z0-9_-]+$/

export function isValidMcpName(name: string): boolean {
  return SAFE_NAME_RE.test(name)
}

// Reserved MCP server names — DELETE is refused for these.
// Case-insensitive comparison (see RESERVED_SET usage).
const RESERVED_NAMES_LOWER = new Set(['ccm'])

export function isReservedMcpName(name: string): boolean {
  return RESERVED_NAMES_LOWER.has(name.toLowerCase())
}

// ─── Read helpers ─────────────────────────────────────────────────────────────

/**
 * Read the current mcpServers map from settings.json for a given scope.
 * Returns empty object when mcpServers key is absent.
 */
async function readMcpServersMap(
  scope: 'user' | 'project',
  opts: McpManagerOpts,
): Promise<Record<string, unknown>> {
  const result = await readSettingsJson(scope, opts)
  const raw = result.unknown?.['mcpServers']
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    return { ...(raw as Record<string, unknown>) }
  }
  return {}
}

/**
 * Convert a raw mcpServers entry object into a typed McpServerConfig.
 * Returns null if the entry is malformed (not an object).
 */
function parseRawEntry(raw: unknown): McpServerConfig | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>

  const type = r['type']
  if (type !== 'stdio' && type !== 'http' && type !== 'sse') return null

  const entry: McpServerConfig = { type }
  if (typeof r['command'] === 'string') entry.command = r['command']
  if (Array.isArray(r['args'])) entry.args = r['args'] as string[]
  if (typeof r['env'] === 'object' && r['env'] !== null) {
    entry.env = r['env'] as Record<string, string>
  }
  if (typeof r['url'] === 'string') entry.url = r['url']
  return entry
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * List all MCP server entries from settings.json for the given scope.
 * For scope='all', reads both user and project scopes and merges results.
 * Missing mcpServers key → empty list (not an error).
 */
export async function listMcpServers(
  scope: 'user' | 'project' | 'all',
  opts: McpManagerOpts = {},
): Promise<McpServerEntry[]> {
  const scopes: Array<'user' | 'project'> = scope === 'all' ? ['user', 'project'] : [scope]
  const entries: McpServerEntry[] = []

  for (const s of scopes) {
    try {
      const map = await readMcpServersMap(s, opts)
      for (const [name, raw] of Object.entries(map)) {
        const config = parseRawEntry(raw)
        if (config !== null) {
          entries.push({ ...config, scope: s, name })
        }
      }
    } catch {
      // Missing or malformed settings.json → skip that scope
    }
  }

  return entries
}

/**
 * Get a single MCP server entry by scope + name.
 * @throws Error with code 'NOT_FOUND' if the entry doesn't exist.
 */
export async function getMcpServer(
  scope: 'user' | 'project',
  name: string,
  opts: McpManagerOpts = {},
): Promise<McpServerEntry> {
  const map = await readMcpServersMap(scope, opts)
  const raw = map[name]
  const config = raw !== undefined ? parseRawEntry(raw) : null
  if (config === null) {
    const err = new Error(`MCP server '${name}' not found in ${scope} scope`)
    ;(err as NodeJS.ErrnoException).code = 'NOT_FOUND'
    throw err
  }
  return { ...config, scope, name }
}

/**
 * Create or update an MCP server entry in settings.json.
 *
 * ADR-007: reads the ENTIRE mcpServers map, merges the single entry, then
 * writes the entire map back via writeSettingsJson. This preserves:
 *   - Other mcpServers entries (deep-merge within the map)
 *   - All other settings keys (model, theme, hooks, etc.) — handled by writer
 */
export async function upsertMcpServer(
  scope: 'user' | 'project',
  name: string,
  config: McpServerConfig,
  opts: McpManagerOpts = {},
): Promise<McpServerEntry> {
  // Read existing mcpServers map (ADR-007: must preserve all other entries)
  const existing = await readMcpServersMap(scope, opts)

  // Build the raw entry object to store (only include defined fields)
  const rawEntry: Record<string, unknown> = { type: config.type }
  if (config.command !== undefined) rawEntry['command'] = config.command
  if (config.args !== undefined) rawEntry['args'] = config.args
  if (config.env !== undefined) rawEntry['env'] = config.env
  if (config.url !== undefined) rawEntry['url'] = config.url

  // Deep-merge: add/replace only this entry, keep all others
  const mergedMap = { ...existing, [name]: rawEntry }

  const writeOpts: Parameters<typeof writeSettingsJson>[2] = { noBackup: true }
  if (opts.cwd !== undefined) writeOpts.cwd = opts.cwd
  if (opts.home !== undefined) writeOpts.home = opts.home
  await writeSettingsJson(scope, { unknownFields: { mcpServers: mergedMap } }, writeOpts)

  return { ...config, scope, name }
}

/**
 * Delete an MCP server entry from settings.json.
 *
 * @throws Error 'RESERVED' if name is protected (e.g. 'ccm')
 * @throws Error 'NOT_FOUND' if entry doesn't exist
 *
 * ADR-007: reads entire mcpServers map, removes the one entry, writes back
 * the rest. Other entries AND other settings keys are preserved.
 */
export async function deleteMcpServer(
  scope: 'user' | 'project',
  name: string,
  opts: McpManagerOpts = {},
): Promise<void> {
  // Reserved name protection — parallel to architect protect in Sprint 19
  if (isReservedMcpName(name)) {
    const err = new Error(`MCP server '${name}' is reserved and cannot be deleted`)
    ;(err as NodeJS.ErrnoException & { code: string }).code = 'RESERVED'
    throw err
  }

  const existing = await readMcpServersMap(scope, opts)
  if (!(name in existing)) {
    const err = new Error(`MCP server '${name}' not found in ${scope} scope`)
    ;(err as NodeJS.ErrnoException).code = 'NOT_FOUND'
    throw err
  }

  // Deep-merge: remove only this entry, keep all others
  const { [name]: _removed, ...remaining } = existing

  const deleteOpts: Parameters<typeof writeSettingsJson>[2] = { noBackup: true }
  if (opts.cwd !== undefined) deleteOpts.cwd = opts.cwd
  if (opts.home !== undefined) deleteOpts.home = opts.home
  await writeSettingsJson(scope, { unknownFields: { mcpServers: remaining } }, deleteOpts)
}
