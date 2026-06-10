/**
 * Sprint 28 T28-3 — Agent hook executor stub.
 *
 * STUB: Anthropic Agent SDK spawn is deferred to Sprint 28B.
 * Returns fallback decision immediately so callers can wire the integration
 * path without real subagent spawning.
 *
 * 'pass-through' fallback semantic: subagent failure/unavailability means
 * "let the original tool call proceed unchanged" — maps to decision: 'allow'
 * (no obstruction). This is distinct from hook.fallback='allow' which means
 * "actively allow" vs "don't interfere."
 *
 * Sprint 28B will replace this with real Agent SDK spawn + result parsing.
 */

import type { AgentHook, AgentHookContext, AgentHookResult } from './types.js'

/**
 * Execute an agent hook against the given context.
 *
 * @stub Returns hook.fallback immediately. No subagent spawned.
 */
export async function executeAgentHook(
  hook: AgentHook,
  _context: AgentHookContext,
): Promise<AgentHookResult> {
  // 'pass-through' means "let original call proceed" → decision: 'allow'
  const decision = hook.fallback === 'pass-through' ? 'allow' : hook.fallback
  return {
    decision,
    reason: 'stub — Anthropic Agent SDK not wired (Sprint 28 MVP)',
    fallbackUsed: true,
  }
}
