/**
 * Sprint 27 T27-1 — Prompt Hook schema.
 *
 * Prompt hooks let users define hook decisions via Claude prompts instead of
 * bash scripts. The executor (Sprint 27B) calls the Anthropic API with
 * interpolated templates; this sprint ships schema + template + stub only.
 */

import { z } from 'zod'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface PromptHook {
  id: string
  /** Claude Code hook event this prompt hook fires on */
  trigger: 'PreToolUse' | 'PermissionRequest'
  /** Template string; ${tool_name} / ${input.command} etc. are interpolated */
  promptTemplate: string
  /** Claude model to use. Defaults to claude-haiku-4-5 (cost-efficient). */
  model?: string
  /** Max tokens for Claude response. Default 256, max 4000. */
  maxTokens?: number
  /** Timeout in ms before fallback fires. Default 5000, max 30000. */
  timeoutMs?: number
  /** Decision when Claude is unavailable or times out */
  fallback: 'allow' | 'block'
  /** Fields from context to use as cache key for response caching (Sprint 27C) */
  cacheKey?: string[]
}

export interface PromptHookContext {
  /** Raw Claude Code hook payload (PreToolUse, PermissionRequest, etc.) */
  payload: Record<string, unknown>
  /** Session ID from Claude Code */
  sessionId?: string
}

export interface PromptHookDecision {
  decision: 'allow' | 'block'
  reason?: string
  /** True when the stub/fallback was used instead of a real API response */
  fallbackUsed?: boolean
}

// ─── Zod schema ───────────────────────────────────────────────────────────────

export const PromptHookZ = z.object({
  id: z.string().min(1),
  trigger: z.enum(['PreToolUse', 'PermissionRequest']),
  promptTemplate: z.string().min(1),
  model: z.string().optional(),
  maxTokens: z.number().int().positive().max(4000).optional(),
  timeoutMs: z.number().int().positive().max(30000).optional(),
  fallback: z.enum(['allow', 'block']),
  cacheKey: z.array(z.string()).optional(),
})
