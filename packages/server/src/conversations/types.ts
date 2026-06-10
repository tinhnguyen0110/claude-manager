/**
 * Sprint 36 T36-1 — Conversation history types.
 *
 * TOLERANT design (ADR-014 schema-drift defense):
 *   - `role` accepts any string, coerces unknown values to 'unknown'
 *   - Never throw on unexpected enum values from JSONL files
 *   - Claude Code may add new line types; unknown → skip gracefully
 */

import { z } from 'zod'

// ─── Types ────────────────────────────────────────────────────────────────────

export type ConversationRole = 'user' | 'assistant' | 'system' | 'tool' | 'unknown'

export interface ConversationMessage {
  role: ConversationRole
  /** Extracted text content from the message */
  content: string
  timestamp: string
  model?: string
  tokenInput?: number
  tokenOutput?: number
  /** Tool names used in this message (assistant tool_use items) */
  tools?: string[]
}

export interface ConversationSummary {
  project: string
  id: string
  /** ISO timestamp of first message */
  startedAt: string
  /** ISO timestamp of last message */
  lastActiveAt: string
  messageCount: number
  sizeBytes: number
}

// ─── Zod schemas ──────────────────────────────────────────────────────────────

/**
 * Tolerant role parser: any string that isn't a known role → 'unknown'.
 * Prevents parse failures when Claude Code adds new roles.
 */
const KNOWN_ROLES = new Set(['user', 'assistant', 'system', 'tool'])
export const ConversationRoleZ = z
  .string()
  .transform((v): ConversationRole => (KNOWN_ROLES.has(v) ? (v as ConversationRole) : 'unknown'))

export const ConversationMessageZ = z.object({
  role: ConversationRoleZ,
  content: z.string(),
  timestamp: z.string(),
  model: z.string().optional(),
  tokenInput: z.number().int().nonnegative().optional(),
  tokenOutput: z.number().int().nonnegative().optional(),
  tools: z.array(z.string()).optional(),
})

export const ConversationSummaryZ = z.object({
  project: z.string().min(1),
  id: z.string().min(1),
  startedAt: z.string(),
  lastActiveAt: z.string(),
  messageCount: z.number().int().nonnegative(),
  sizeBytes: z.number().int().nonnegative(),
})
