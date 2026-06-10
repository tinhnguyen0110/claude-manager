/**
 * Extractor: assistant message content items where type === 'tool_use'
 *
 * Emits a ToolCallInsert per tool_use item. Status is always 'pending'
 * at parse time; updated when matching tool_result line arrives (T8 scope).
 *
 * Tool call IDs observed in real fixtures:
 *   - Anthropic API: "toolu_01..."
 *   - MiniMax/other: "call_function_<alphanum>_<n>"
 * Both are accepted as-is.
 */

import type { ToolCallInsert } from '../../../db/schema.js'
import type { ParsedLine } from '../jsonl-incremental.js'

export interface ToolUseItem {
  type: 'tool_use'
  id: string
  name: string
  input: Record<string, unknown>
}

/**
 * Extract tool_use content items from an assistant message content array.
 * Returns empty array if content has no tool_use items or is malformed.
 */
export function extractToolUse(line: ParsedLine, sessionId: string): ToolCallInsert[] {
  const msg = line.raw['message']
  if (typeof msg !== 'object' || msg === null) return []

  const content = (msg as Record<string, unknown>)['content']
  if (!Array.isArray(content)) return []

  const result: ToolCallInsert[] = []

  for (const item of content) {
    if (typeof item !== 'object' || item === null) continue
    const c = item as Record<string, unknown>
    if (c['type'] !== 'tool_use') continue

    const id = typeof c['id'] === 'string' ? c['id'] : null
    const name = typeof c['name'] === 'string' ? c['name'] : null
    if (!id || !name) continue

    const input =
      typeof c['input'] === 'object' && c['input'] !== null && !Array.isArray(c['input'])
        ? (c['input'] as Record<string, unknown>)
        : {}

    const timestamp =
      typeof line.raw['timestamp'] === 'string'
        ? new Date(line.raw['timestamp']).getTime()
        : Date.now()

    result.push({
      id,
      sessionId,
      toolName: name,
      input: input as unknown,
      output: null,
      durationMs: null,
      status: 'pending',
      createdAt: timestamp,
      hookEvent: 'PreToolUse', // Sprint 15B T15B-B3: tool_use originates from PreToolUse
    } as typeof import('../../../db/schema.js').toolCalls.$inferInsert)
  }

  return result
}
