/**
 * Sprint 27 T27-3 — Prompt hook executor stub.
 *
 * STUB: Anthropic API integration is deferred to Sprint 27B.
 * This module returns the fallback decision immediately so callers can
 * wire the integration path without incurring real API costs.
 *
 * Replace this file in Sprint 27B with the real executor that:
 *   1. Calls interpolate() on the template
 *   2. Sends to Anthropic API with model + maxTokens
 *   3. Parses structured ALLOW/BLOCK response
 *   4. Respects timeoutMs (AbortController)
 *   5. Falls back to hook.fallback on any error/timeout
 */

import type { PromptHook, PromptHookContext, PromptHookDecision } from './types.js'

/**
 * Execute a prompt hook against the given context.
 *
 * @stub Returns hook.fallback immediately. No API calls made.
 */
export async function executePromptHook(
  hook: PromptHook,
  _context: PromptHookContext,
): Promise<PromptHookDecision> {
  return {
    decision: hook.fallback,
    reason: 'stub — Anthropic API not wired (Sprint 27 MVP)',
    fallbackUsed: true,
  }
}
