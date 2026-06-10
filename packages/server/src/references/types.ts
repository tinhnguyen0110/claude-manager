/**
 * Sprint 35 T35-1 — Cross-entity reference graph types.
 *
 * A Reference is a directed edge: fromKind:fromId → toKind:toId with a link_type label.
 * Graph semantics:
 *   - Self-references allowed (e.g. agent references itself in its body)
 *   - Cycles allowed (A→B and B→A both recorded)
 *   - Broken refs (toId doesn't exist) are first-class data for Sprint 35D scanner
 */

import { z } from 'zod'

// ─── Enums ────────────────────────────────────────────────────────────────────

export type RefKind = 'agent' | 'skill' | 'mcp' | 'plugin' | 'status-line' | 'rule' | 'hook'

export type LinkType =
  | 'uses-skill' // agent uses a skill (via tools array or instructions)
  | 'uses-mcp' // agent or plugin uses an MCP server
  | 'uses-agent' // entity references another agent by name
  | 'uses-rule' // entity uses a rule
  | 'triggers-hook' // entity triggers a hook
  | 'refers-file' // entity references a file path
  | 'installed-by-plugin' // mcp server installed by a plugin
  | 'provides-agent' // plugin provides an agent
  | 'provides-skill' // plugin provides a skill
  | 'provides-hook' // plugin provides a hook

// ─── Interface ────────────────────────────────────────────────────────────────

export interface Reference {
  /** Deterministic id: `${fromKind}:${fromId}:${toKind}:${toId}:${linkType}` */
  id: string
  fromKind: RefKind
  fromId: string
  toKind: RefKind
  toId: string
  linkType: LinkType
  createdAt: number
}

// ─── Zod schemas ──────────────────────────────────────────────────────────────

export const RefKindZ = z.enum(['agent', 'skill', 'mcp', 'plugin', 'status-line', 'rule', 'hook'])

export const LinkTypeZ = z.enum([
  'uses-skill',
  'uses-mcp',
  'uses-agent',
  'uses-rule',
  'triggers-hook',
  'refers-file',
  'installed-by-plugin',
  'provides-agent',
  'provides-skill',
  'provides-hook',
])

export const ReferenceSchema: z.ZodType<Reference> = z.object({
  id: z.string().min(1),
  fromKind: RefKindZ,
  fromId: z.string().min(1),
  toKind: RefKindZ,
  toId: z.string().min(1),
  linkType: LinkTypeZ,
  createdAt: z.number().int().positive(),
})

// ─── ID helper ────────────────────────────────────────────────────────────────

/**
 * Compute a deterministic Reference id from its components.
 * Same semantics as the UNIQUE constraint: (fromKind, fromId, toKind, toId, linkType).
 */
export function makeRefId(
  fromKind: RefKind,
  fromId: string,
  toKind: RefKind,
  toId: string,
  linkType: LinkType,
): string {
  return `${fromKind}:${fromId}:${toKind}:${toId}:${linkType}`
}
