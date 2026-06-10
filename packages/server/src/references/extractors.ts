/**
 * Sprint 35 T35-3 — Reference extractors.
 *
 * Pure functions: entity → Reference edges (without id/createdAt — store adds those).
 * All extractors are defensive: malformed input → return [] (never throw).
 * "MVP" notes inline where real logic is deferred to 35B+.
 */

import type { RefKind, LinkType } from './types.js'

// Partial Reference (store fills in id + createdAt)
type RefEdge = {
  fromKind: RefKind
  fromId: string
  toKind: RefKind
  toId: string
  linkType: LinkType
}

// ─── Artifact types (minimal — only fields extractors care about) ─────────────

interface AgentArtifact {
  name: string
  tools?: string[]
  /** Markdown body = agent instructions */
  body?: string
  description?: string
}

interface SkillArtifact {
  name: string
  body?: string
  /** Optional scripts array in frontmatter (future) */
  scripts?: string[]
}

interface McpArtifact {
  name: string
  /** If installed by a plugin, pluginId is set */
  pluginId?: string
}

interface PluginArtifact {
  name: string
  /** Agent names provided by this plugin */
  agents?: string[]
  /** Skill names provided by this plugin */
  skills?: string[]
  /** Hook names provided by this plugin */
  hooks?: string[]
}

interface StatusLineArtifact {
  type: 'command' | 'none'
  command?: string
}

// Note: Rule is leaf node for MVP — rules don't reference other entities.
interface RuleArtifact {
  id: string
}

// ─── Known names for substring matching (MVP heuristic) ──────────────────────

/** Well-known agent names used for substring matching in body text */
const KNOWN_AGENT_NAMES = ['architect', 'be', 'fe', 'tester', 'designer', 'general-purpose']

/** Detect if a word-boundary match exists for a known name in text */
function mentionsName(text: string, name: string): boolean {
  const re = new RegExp(`\\b${name.replace(/-/g, '[-]?')}\\b`, 'i')
  return re.test(text)
}

// ─── Extractors ───────────────────────────────────────────────────────────────

/**
 * Extract refs from an agent definition.
 * - tools[] → skill name match → uses-skill
 * - body text → known agent names → uses-agent (substring, MVP heuristic)
 */
export function extractAgentRefs(agent: AgentArtifact): RefEdge[] {
  try {
    const refs: RefEdge[] = []
    const fromKind: RefKind = 'agent'
    const fromId = agent.name

    // tools array → check for skill-like names (contains '-' or matches skill dir pattern)
    if (Array.isArray(agent.tools)) {
      for (const tool of agent.tools) {
        if (typeof tool !== 'string') continue
        // Tool names that look like skill names (e.g. 'create-team', 'intent-mirror')
        // MVP: any tool name with a hyphen is treated as a potential skill reference
        if (tool.includes('-')) {
          refs.push({ fromKind, fromId, toKind: 'skill', toId: tool, linkType: 'uses-skill' })
        }
      }
    }

    // Scan body for known agent names
    const bodyText = [agent.body ?? '', agent.description ?? ''].join(' ')
    if (bodyText.trim()) {
      for (const agentName of KNOWN_AGENT_NAMES) {
        if (agentName !== fromId && mentionsName(bodyText, agentName)) {
          refs.push({
            fromKind,
            fromId,
            toKind: 'agent',
            toId: agentName,
            linkType: 'uses-agent',
          })
        }
      }
    }

    return refs
  } catch {
    return []
  }
}

/**
 * Extract refs from a skill definition.
 * - `scripts` frontmatter field → file paths → refers-file
 * - Body scanning deferred to 35B
 */
export function extractSkillRefs(skill: SkillArtifact): RefEdge[] {
  try {
    const refs: RefEdge[] = []
    const fromKind: RefKind = 'skill'
    const fromId = skill.name

    if (Array.isArray(skill.scripts)) {
      for (const script of skill.scripts) {
        if (typeof script === 'string' && script.trim()) {
          refs.push({ fromKind, fromId, toKind: 'skill', toId: script, linkType: 'refers-file' })
        }
      }
    }

    return refs
  } catch {
    return []
  }
}

/**
 * Extract refs from an MCP server config.
 * - pluginId field → installed-by-plugin ref
 */
export function extractMcpRefs(mcp: McpArtifact): RefEdge[] {
  try {
    const refs: RefEdge[] = []
    if (typeof mcp.pluginId === 'string' && mcp.pluginId.trim()) {
      refs.push({
        fromKind: 'mcp',
        fromId: mcp.name,
        toKind: 'plugin',
        toId: mcp.pluginId,
        linkType: 'installed-by-plugin',
      })
    }
    return refs
  } catch {
    return []
  }
}

/**
 * Extract refs from a plugin definition.
 * - agents[] → provides-agent
 * - skills[] → provides-skill
 * - hooks[] → provides-hook
 */
export function extractPluginRefs(plugin: PluginArtifact): RefEdge[] {
  try {
    const refs: RefEdge[] = []
    const fromKind: RefKind = 'plugin'
    const fromId = plugin.name

    for (const name of plugin.agents ?? []) {
      if (typeof name === 'string' && name.trim())
        refs.push({ fromKind, fromId, toKind: 'agent', toId: name, linkType: 'provides-agent' })
    }
    for (const name of plugin.skills ?? []) {
      if (typeof name === 'string' && name.trim())
        refs.push({ fromKind, fromId, toKind: 'skill', toId: name, linkType: 'provides-skill' })
    }
    for (const name of plugin.hooks ?? []) {
      if (typeof name === 'string' && name.trim())
        refs.push({ fromKind, fromId, toKind: 'hook', toId: name, linkType: 'provides-hook' })
    }

    return refs
  } catch {
    return []
  }
}

/**
 * Extract refs from a status-line config.
 * - command field path → refers-file
 * Note: only the executable path is extracted (first space-delimited token).
 */
export function extractStatusLineRefs(
  config: StatusLineArtifact,
  id: string = 'status-line',
): RefEdge[] {
  try {
    if (config.type !== 'command' || typeof config.command !== 'string') return []
    const execPath = config.command.trim().split(/\s+/)[0] ?? ''
    if (!execPath) return []
    return [
      {
        fromKind: 'status-line',
        fromId: id,
        toKind: 'skill',
        toId: execPath,
        linkType: 'refers-file',
      },
    ]
  } catch {
    return []
  }
}

/**
 * Extract refs from a rule.
 * Rules are leaf nodes for MVP — they don't reference other entities directly.
 * Sprint 35B: scan condition.field paths for agent/skill name patterns.
 */
export function extractRuleRefs(_rule: RuleArtifact): RefEdge[] {
  // MVP: rules are leaf nodes. No outbound refs extracted.
  // Sprint 35B: implement field-path scanning for entity name patterns.
  return []
}
