/**
 * Sprint 30 T30-3 — Pattern miner stub.
 *
 * STUB: real mining algorithms deferred to Sprint 30B.
 * Returns empty array immediately so callers can integrate without
 * waiting for the full mining implementation.
 *
 * Sprint 30B will implement:
 *   - Tool-sequence detection (N-gram frequency in tool_calls)
 *   - Error-pattern detection (tool error messages + resolutions)
 *   - Deviation-from-plan detection (actual vs TodoWrite plan)
 *   - Tool-by-project distribution (heat map of tool usage per cwd)
 *
 * IMPORTANT: mineInsights must receive PRE-REDACTED session content.
 * Callers must run redactAll() on any text before passing to this function.
 */

import type { Insight } from './types.js'

/**
 * Mine cross-session insights from the given session IDs.
 *
 * @stub Returns [] immediately. No DB queries, no analysis.
 */
export async function mineInsights(_sessionIds: string[]): Promise<Insight[]> {
  return []
}
