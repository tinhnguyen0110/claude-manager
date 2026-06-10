/**
 * Sprint 22 T22-1 — Plugin + Marketplace Manager.
 *
 * REUSES Sprint 3 settings reader/writer (ADR-007 compliant IO).
 * Pattern parallel to Sprint 21 mcp-config/manager.ts.
 *
 * Manipulates two settings.json fields:
 *   - `extraKnownMarketplaces`: {[name]: {source: {...}}}
 *   - `enabledPlugins`: {["plugin@marketplace"]: boolean}
 *
 * Real format observed in settings.json:
 *   extraKnownMarketplaces["claude-code-lsps"] = { source: { source: "github", repo: "..." } }
 *   enabledPlugins["pyright@claude-code-lsps"] = true
 *
 * ADR-007 deep-merge (same Sprint 21 pattern):
 *   read existing field map → modify single entry → write ENTIRE map back
 *   so other entries and other settings keys are never clobbered.
 *
 * Reserved marketplace: 'claude-plugins-official' (case-insensitive).
 * DELETE is refused — it's the built-in Anthropic marketplace.
 */

import { readSettingsJson } from '../settings/reader.js'
import { writeSettingsJson } from '../settings/writer.js'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface MarketplaceSource {
  /** Type/provider of the marketplace. 'github' is the only known value today. */
  type?: string
  /** Alternative field name used by real Claude Code settings ('source' instead of 'type') */
  source?: string
  repo: string
  [key: string]: unknown // allow additional fields from real Claude Code
}

export interface Marketplace {
  scope: 'user' | 'project'
  name: string
  source: MarketplaceSource
}

export interface Plugin {
  scope: 'user' | 'project'
  /** Full key: 'pluginName@marketplaceName' */
  key: string
  /** Plugin part (before @) */
  name: string
  /** Marketplace part (after @) */
  marketplace: string
  enabled: boolean
}

export interface PluginManagerOpts {
  cwd?: string
  home?: string
}

// ─── Validation ───────────────────────────────────────────────────────────────

const SAFE_NAME_RE = /^[a-zA-Z0-9_-]+$/

export function isValidMarketplaceName(name: string): boolean {
  return SAFE_NAME_RE.test(name)
}

/**
 * Plugin key must be <plugin>@<marketplace> where both parts are safe names.
 * Rejects keys with path traversal chars.
 */
export function isValidPluginKey(key: string): boolean {
  const atIdx = key.indexOf('@')
  if (atIdx <= 0 || atIdx === key.length - 1) return false
  const plugin = key.slice(0, atIdx)
  const marketplace = key.slice(atIdx + 1)
  return SAFE_NAME_RE.test(plugin) && SAFE_NAME_RE.test(marketplace)
}

const RESERVED_MARKETPLACE_LOWER = 'claude-plugins-official'

export function isReservedMarketplace(name: string): boolean {
  return name.toLowerCase() === RESERVED_MARKETPLACE_LOWER
}

// ─── Settings field readers ───────────────────────────────────────────────────

async function readMarketplacesMap(
  scope: 'user' | 'project',
  opts: PluginManagerOpts,
): Promise<Record<string, unknown>> {
  const result = await readSettingsJson(scope, opts)
  // extraKnownMarketplaces is a KNOWN field (in KNOWN_FIELD_LIST) — read from known
  const raw = result.known?.['extraKnownMarketplaces'] ?? result.unknown?.['extraKnownMarketplaces']
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    return { ...(raw as Record<string, unknown>) }
  }
  return {}
}

async function readPluginsMap(
  scope: 'user' | 'project',
  opts: PluginManagerOpts,
): Promise<Record<string, unknown>> {
  const result = await readSettingsJson(scope, opts)
  // enabledPlugins is a KNOWN field (in KNOWN_FIELD_LIST) — read from known
  const raw = result.known?.['enabledPlugins'] ?? result.unknown?.['enabledPlugins']
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    return { ...(raw as Record<string, unknown>) }
  }
  return {}
}

function parseMarketplaceEntry(
  name: string,
  raw: unknown,
  scope: 'user' | 'project',
): Marketplace | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  const srcRaw = r['source']
  if (typeof srcRaw !== 'object' || srcRaw === null) return null
  const src = srcRaw as Record<string, unknown>
  if (typeof src['repo'] !== 'string') return null
  // Store source verbatim (real settings uses `source.source: "github"`, dispatch uses `source.type`)
  return { scope, name, source: src as MarketplaceSource }
}

// ─── Marketplace CRUD ─────────────────────────────────────────────────────────

export async function listMarketplaces(
  scope: 'user' | 'project' | 'all',
  opts: PluginManagerOpts = {},
): Promise<Marketplace[]> {
  const scopes: Array<'user' | 'project'> = scope === 'all' ? ['user', 'project'] : [scope]
  const results: Marketplace[] = []
  for (const s of scopes) {
    try {
      const map = await readMarketplacesMap(s, opts)
      for (const [name, raw] of Object.entries(map)) {
        const entry = parseMarketplaceEntry(name, raw, s)
        if (entry !== null) results.push(entry)
      }
    } catch {
      /* missing/malformed settings → skip scope */
    }
  }
  return results
}

export async function upsertMarketplace(
  scope: 'user' | 'project',
  name: string,
  source: MarketplaceSource,
  opts: PluginManagerOpts = {},
): Promise<Marketplace> {
  const existing = await readMarketplacesMap(scope, opts)
  const mergedMap = { ...existing, [name]: { source } }
  const writeOpts: Parameters<typeof writeSettingsJson>[2] = { noBackup: true }
  if (opts.cwd !== undefined) writeOpts.cwd = opts.cwd
  if (opts.home !== undefined) writeOpts.home = opts.home
  // Use `known:` not `unknownFields:` — extraKnownMarketplaces is a known field in
  // KNOWN_FIELD_LIST. Writing via unknownFields is silently ignored when the known
  // value takes precedence. Zod validates with safeParse (all fields optional, passes).
  await writeSettingsJson(scope, { known: { extraKnownMarketplaces: mergedMap } }, writeOpts)
  return { scope, name, source }
}

export async function deleteMarketplace(
  scope: 'user' | 'project',
  name: string,
  opts: PluginManagerOpts = {},
): Promise<void> {
  if (isReservedMarketplace(name)) {
    const err = new Error(`Marketplace '${name}' is a built-in and cannot be deleted`)
    ;(err as NodeJS.ErrnoException & { code: string }).code = 'RESERVED'
    throw err
  }
  const existing = await readMarketplacesMap(scope, opts)
  if (!(name in existing)) {
    const err = new Error(`Marketplace '${name}' not found in ${scope} scope`)
    ;(err as NodeJS.ErrnoException).code = 'NOT_FOUND'
    throw err
  }
  const { [name]: _removed, ...remaining } = existing
  const writeOpts: Parameters<typeof writeSettingsJson>[2] = { noBackup: true }
  if (opts.cwd !== undefined) writeOpts.cwd = opts.cwd
  if (opts.home !== undefined) writeOpts.home = opts.home
  await writeSettingsJson(scope, { known: { extraKnownMarketplaces: remaining } }, writeOpts)
}

// ─── Plugin CRUD ──────────────────────────────────────────────────────────────

export async function listInstalledPlugins(
  scope: 'user' | 'project' | 'all',
  opts: PluginManagerOpts = {},
): Promise<Plugin[]> {
  const scopes: Array<'user' | 'project'> = scope === 'all' ? ['user', 'project'] : [scope]
  const results: Plugin[] = []
  for (const s of scopes) {
    try {
      const map = await readPluginsMap(s, opts)
      for (const [key, val] of Object.entries(map)) {
        if (!isValidPluginKey(key)) continue
        const atIdx = key.indexOf('@')
        const name = key.slice(0, atIdx)
        const marketplace = key.slice(atIdx + 1)
        results.push({ scope: s, key, name, marketplace, enabled: val === true })
      }
    } catch {
      /* skip */
    }
  }
  return results
}

export async function togglePlugin(
  scope: 'user' | 'project',
  key: string,
  enabled: boolean,
  opts: PluginManagerOpts = {},
): Promise<Plugin> {
  const atIdx = key.indexOf('@')
  const pluginName = key.slice(0, atIdx)
  const marketplaceName = key.slice(atIdx + 1)

  // Validate marketplace exists (or is the built-in)
  if (!isReservedMarketplace(marketplaceName)) {
    const marketplaces = await readMarketplacesMap(scope, opts)
    if (!(marketplaceName in marketplaces)) {
      const err = new Error(
        `Marketplace '${marketplaceName}' not found in ${scope} scope — cannot install plugin '${pluginName}'`,
      )
      ;(err as NodeJS.ErrnoException & { code: string }).code = 'MARKETPLACE_NOT_FOUND'
      throw err
    }
  }

  const existing = await readPluginsMap(scope, opts)
  const mergedMap = { ...existing, [key]: enabled }
  const writeOpts: Parameters<typeof writeSettingsJson>[2] = { noBackup: true }
  if (opts.cwd !== undefined) writeOpts.cwd = opts.cwd
  if (opts.home !== undefined) writeOpts.home = opts.home
  // enabledPlugins is a known field — use known: for precedence over existing value
  await writeSettingsJson(scope, { known: { enabledPlugins: mergedMap } }, writeOpts)
  return { scope, key, name: pluginName, marketplace: marketplaceName, enabled }
}

export async function removePlugin(
  scope: 'user' | 'project',
  key: string,
  opts: PluginManagerOpts = {},
): Promise<void> {
  const existing = await readPluginsMap(scope, opts)
  if (!(key in existing)) {
    const err = new Error(`Plugin '${key}' not installed in ${scope} scope`)
    ;(err as NodeJS.ErrnoException).code = 'NOT_FOUND'
    throw err
  }
  const { [key]: _removed, ...remaining } = existing
  const writeOpts: Parameters<typeof writeSettingsJson>[2] = { noBackup: true }
  if (opts.cwd !== undefined) writeOpts.cwd = opts.cwd
  if (opts.home !== undefined) writeOpts.home = opts.home
  await writeSettingsJson(scope, { known: { enabledPlugins: remaining } }, writeOpts)
}
