/**
 * Sprint 28 T28-1 — Agent Hook schema.
 *
 * Agent hooks spawn full Claude Code subagents for hook decisions.
 * Extends prompt hook concepts (Sprint 27) with subagent-specific fields:
 *   - subagentType: which built-in agent persona to use
 *   - toolsAllowed: restricts the subagent's tool access (sandbox)
 *   - concurrencyKey: groups hooks for per-key concurrency cap (cost safety)
 *   - resultRouting: what to do with the subagent's findings
 *   - fallback: 'pass-through' = subagent failure → let original call proceed unchanged
 */

import { z } from 'zod'

// ─── Types ────────────────────────────────────────────────────────────────────

export type AgentSubagentType =
  | 'code-reviewer'
  | 'security-auditor'
  | 'test-generator'
  | 'doc-checker'
  | 'general-purpose'

export type AgentResultRouting =
  | 'inject-context' // surface findings to parent session as context
  | 'log-only' // write to server log, no decision impact
  | 'notify' // send SSE notification to dashboard
  | 'block-if-finding' // block original tool call if subagent reports a finding

export type AgentFallback = 'allow' | 'block' | 'pass-through'

export interface AgentHook {
  id: string
  trigger: 'PreToolUse' | 'PermissionRequest'
  /** Template for subagent system prompt; ${field.path} interpolation */
  promptTemplate: string
  subagentType: AgentSubagentType
  /**
   * Tool names the subagent is permitted to use. Defaults to ['Read', 'Grep'] (read-only).
   * Empty array [] = no tools (pure reasoning only).
   */
  toolsAllowed?: string[]
  /**
   * Groups hooks for per-key concurrency cap.
   * Multiple hooks sharing a concurrencyKey share the same concurrency slot.
   * Prevents N hooks × M tools = cost explosion.
   */
  concurrencyKey?: string
  resultRouting: AgentResultRouting
  /** Max wall-clock seconds for subagent to complete. Max 300 (5 min). Default 30. */
  timeoutSec?: number
  /**
   * Decision when subagent fails, times out, or SDK is unavailable.
   * 'pass-through': don't change the original tool call decision; proceed unmodified.
   */
  fallback: AgentFallback
}

export interface AgentHookContext {
  /** Raw Claude Code hook payload */
  payload: Record<string, unknown>
  sessionId?: string
}

export interface AgentHookResult {
  decision: 'allow' | 'block'
  /** Human-readable reason from subagent or fallback message */
  reason?: string
  /** True when stub or fallback was used instead of a real subagent run */
  fallbackUsed?: boolean
  /** Structured findings from subagent (result routing payload) */
  findings?: unknown
}

// ─── Zod schema ───────────────────────────────────────────────────────────────

export const AgentHookZ = z.object({
  id: z.string().min(1),
  trigger: z.enum(['PreToolUse', 'PermissionRequest']),
  promptTemplate: z.string().min(1),
  subagentType: z.enum([
    'code-reviewer',
    'security-auditor',
    'test-generator',
    'doc-checker',
    'general-purpose',
  ]),
  toolsAllowed: z.array(z.string().min(1)).optional(),
  concurrencyKey: z.string().min(1).max(128).optional(),
  resultRouting: z.enum(['inject-context', 'log-only', 'notify', 'block-if-finding']),
  timeoutSec: z.number().int().positive().max(300).optional(),
  fallback: z.enum(['allow', 'block', 'pass-through']),
})
