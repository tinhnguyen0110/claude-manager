/**
 * plugin-format.ts — Plugin type constants + helpers (Sprint 63 T63-2).
 */
import type { PluginEntry } from '../../api/client'

// ─── Type badge mapping ───────────────────────────────────────────────────────

export interface PluginTypeBadge {
  label: string
  color: string
  bg: string
  border: string
}

const TYPE_MAP: Record<string, PluginTypeBadge> = {
  lsp: {
    label: 'LSP',
    color: 'var(--info, var(--ink-2))',
    bg: 'var(--bg-3)',
    border: 'var(--border-strong)',
  },
  agent: {
    label: 'Agent',
    color: 'var(--accent)',
    bg: 'var(--accent-soft)',
    border: 'var(--accent-line)',
  },
  skill: { label: 'Skills', color: 'var(--ok)', bg: 'var(--ok-soft)', border: '#2a4a2c' },
  hook: { label: 'Hooks', color: 'var(--warn)', bg: 'var(--warn-soft)', border: '#4a3a1f' },
  mcp: { label: 'MCP', color: 'var(--ink-2)', bg: 'var(--bg-3)', border: 'var(--border-strong)' },
}

const DEFAULT_BADGE: PluginTypeBadge = {
  label: 'Plugin',
  color: 'var(--ink-3)',
  bg: 'var(--bg-3)',
  border: 'var(--border)',
}

export function getPluginTypeBadge(name: string): PluginTypeBadge {
  const n = name.toLowerCase()
  if (n.includes('lsp') || n.includes('language-server')) return TYPE_MAP['lsp']!
  if (n.includes('agent')) return TYPE_MAP['agent']!
  if (n.includes('skill')) return TYPE_MAP['skill']!
  if (n.includes('hook')) return TYPE_MAP['hook']!
  if (n.includes('mcp')) return TYPE_MAP['mcp']!
  return DEFAULT_BADGE
}

/** Extract plugin type string for data-testid */
export function getPluginTypeLabel(name: string): string {
  return getPluginTypeBadge(name).label
}

// ─── Contents inspection ──────────────────────────────────────────────────────

export interface PluginContents {
  skills: number
  agents: number
  hooks: number
  commands: number
  mcpServers: number
}

/** Derive content counts from plugin name/key heuristics */
export function estimateContents(plugin: PluginEntry): PluginContents {
  // Real content introspection would require a BE endpoint;
  // use name heuristics as a placeholder until BE adds a contents field
  const n = plugin.name.toLowerCase()
  return {
    skills: n.includes('skill') ? 1 : 0,
    agents: n.includes('agent') ? 1 : 0,
    hooks: n.includes('hook') ? 1 : 0,
    commands: n.includes('command') || n.includes('cmd') ? 1 : 0,
    mcpServers: n.includes('mcp') ? 1 : 0,
  }
}

export function formatContents(c: PluginContents): string {
  const parts: string[] = []
  if (c.skills > 0) parts.push(`${c.skills} skill${c.skills !== 1 ? 's' : ''}`)
  if (c.agents > 0) parts.push(`${c.agents} agent${c.agents !== 1 ? 's' : ''}`)
  if (c.hooks > 0) parts.push(`${c.hooks} hook${c.hooks !== 1 ? 's' : ''}`)
  if (c.commands > 0) parts.push(`${c.commands} command${c.commands !== 1 ? 's' : ''}`)
  if (c.mcpServers > 0) parts.push(`${c.mcpServers} MCP server${c.mcpServers !== 1 ? 's' : ''}`)
  return parts.join(' · ')
}
