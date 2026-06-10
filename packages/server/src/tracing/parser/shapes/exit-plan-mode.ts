/**
 * Extractor: ExitPlanMode tool_use — Claude Code's official plan-capture mechanism.
 *
 * Sprint 77 T77-BE-2. Replaces mcp__ui__present (dropped — was a 3rd-party custom shape).
 *
 * ExitPlanMode is the built-in tool invoked by Shift+Tab in Claude Code when the
 * user confirms a plan. Real input shape (verified from live JSONL):
 *   {
 *     plan: "# Plan: ...\n\n## Context\n...",
 *     planFilePath: "/home/user/.claude/plans/name.md"  // optional in older versions
 *   }
 *
 * Extractor does NOT assign version — db-writer handles monotonic versioning.
 * Idempotent by tool_use_id PK (ON CONFLICT DO NOTHING in db-writer).
 *
 * Defensive cases:
 *   - input.plan missing or empty → SKIP
 *   - input.planFilePath missing → null (older Claude Code versions)
 *   - tool_use.id missing → SKIP
 *   - content item is not ExitPlanMode → null (caller filters)
 */

import type { ParsedLine } from '../jsonl-incremental.js'

export interface ExitPlanModeInsert {
  id: string
  sessionId: string
  content: string
  planFilePath: string | null
  source: 'ExitPlanMode'
  createdAt: number
}

/**
 * Extract a single ExitPlanMode plan insert from one tool_use content item.
 * Returns null if the item is not ExitPlanMode or is missing required fields.
 */
export function extractExitPlanMode(
  toolUseItem: Record<string, unknown>,
  sessionId: string,
  lineTimestamp: number,
): ExitPlanModeInsert | null {
  if (toolUseItem['type'] !== 'tool_use' || toolUseItem['name'] !== 'ExitPlanMode') return null

  const id = toolUseItem['id']
  if (typeof id !== 'string' || id.length === 0) return null

  const input = toolUseItem['input']
  if (typeof input !== 'object' || input === null) return null
  const inputMap = input as Record<string, unknown>

  // input.plan is the markdown content — required and non-empty
  const plan = inputMap['plan']
  if (typeof plan !== 'string' || plan.trim().length === 0) return null

  // input.planFilePath — optional; older Claude Code versions may omit it
  const planFilePath =
    typeof inputMap['planFilePath'] === 'string' && inputMap['planFilePath'].length > 0
      ? inputMap['planFilePath']
      : null

  return {
    id,
    sessionId,
    content: plan,
    planFilePath,
    source: 'ExitPlanMode',
    createdAt: lineTimestamp,
  }
}

/**
 * Find all ExitPlanMode plan entries in an assistant line.
 * Returns ExitPlanModeInserts without version (db-writer assigns versions).
 */
export function extractExitPlanModeFromLine(
  line: ParsedLine,
  sessionId: string,
): ExitPlanModeInsert[] {
  const msg = line.raw['message']
  if (typeof msg !== 'object' || msg === null) return []

  const content = (msg as Record<string, unknown>)['content']
  if (!Array.isArray(content)) return []

  const timestamp =
    typeof line.raw['timestamp'] === 'string'
      ? new Date(line.raw['timestamp']).getTime()
      : Date.now()

  const result: ExitPlanModeInsert[] = []
  for (const item of content) {
    if (typeof item !== 'object' || item === null) continue
    const c = item as Record<string, unknown>
    const plan = extractExitPlanMode(c, sessionId, timestamp)
    if (plan !== null) result.push(plan)
  }
  return result
}
