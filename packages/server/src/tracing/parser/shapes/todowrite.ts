/**
 * Extractor: TodoWrite tool_use items
 *
 * TodoWrite is a FULL REPLACEMENT — every call rewrites the entire todo list.
 * This extractor emits TaskInsert[] for the current snapshot. The caller
 * (T6 cold-start) is responsible for DELETE + INSERT semantics.
 *
 * Todo ID derivation: `${sessionId}:todo:${index}` — deterministic and stable
 * across successive TodoWrite calls (index-based row identity), enabling
 * UPSERT instead of DELETE+INSERT if the caller prefers.
 *
 * Status mapping (real fixture confirmed):
 *   'pending'     → 'pending'
 *   'in_progress' → 'in_progress'
 *   'completed'   → 'done'   (tasks table uses 'done', not 'completed')
 *
 * Real fixture source: todowrite-tool-use.jsonl (DevCrew project, MiniMax model)
 * tool_use.id format: "call_function_<alphanum>_<n>" (differs from Anthropic "toolu_...")
 * todos[] shape: {content: string, status: string, activeForm: string}
 */

import type { TaskInsert } from '../../../db/schema.js'
import type { ParsedLine } from '../jsonl-incremental.js'

/** Raw todo item as seen in TodoWrite.input.todos[] */
interface RawTodo {
  content?: string
  status?: string
  activeForm?: string
}

function mapStatus(raw: string | undefined): string {
  switch (raw) {
    case 'completed':
      return 'done'
    case 'in_progress':
      return 'in_progress'
    default:
      return 'pending'
  }
}

/**
 * Extract TaskInsert[] from a tool_use content item where name === 'TodoWrite'.
 * Returns empty array if `todos` is absent, not an array, or item is malformed.
 *
 * @param toolUseItem - the content item (`{type:'tool_use', name:'TodoWrite', input:{todos:[]}}`)
 * @param sessionId   - session this TodoWrite belongs to
 * @param lineTimestamp - timestamp from the parent JSONL line
 */
export function extractTodoWrite(
  toolUseItem: Record<string, unknown>,
  sessionId: string,
  lineTimestamp: number,
): TaskInsert[] {
  if (toolUseItem['type'] !== 'tool_use' || toolUseItem['name'] !== 'TodoWrite') return []

  const input = toolUseItem['input']
  if (typeof input !== 'object' || input === null) return []

  const todos = (input as Record<string, unknown>)['todos']
  // Malformed: todos is absent or not an array
  if (!Array.isArray(todos)) return []

  const result: TaskInsert[] = []

  for (let i = 0; i < todos.length; i++) {
    const todo = todos[i] as RawTodo
    if (typeof todo !== 'object' || todo === null) continue

    const title = typeof todo['content'] === 'string' ? todo['content'] : `Todo ${i + 1}`
    const status = mapStatus(typeof todo['status'] === 'string' ? todo['status'] : undefined)

    result.push({
      id: `${sessionId}:todo:${i}`,
      sessionId,
      title,
      description: typeof todo['activeForm'] === 'string' ? todo['activeForm'] : null,
      status,
      startedAt: status === 'in_progress' ? lineTimestamp : null,
      completedAt: status === 'done' ? lineTimestamp : null,
      toolCallCount: 0,
    })
  }

  return result
}

/**
 * Convenience: find all TodoWrite tool_use items in an assistant line and
 * extract tasks from each.
 */
export function extractTodoWriteFromLine(line: ParsedLine, sessionId: string): TaskInsert[] {
  const msg = line.raw['message']
  if (typeof msg !== 'object' || msg === null) return []

  const content = (msg as Record<string, unknown>)['content']
  if (!Array.isArray(content)) return []

  const timestamp =
    typeof line.raw['timestamp'] === 'string'
      ? new Date(line.raw['timestamp']).getTime()
      : Date.now()

  const result: TaskInsert[] = []
  for (const item of content) {
    if (typeof item !== 'object' || item === null) continue
    const c = item as Record<string, unknown>
    if (c['type'] === 'tool_use' && c['name'] === 'TodoWrite') {
      result.push(...extractTodoWrite(c, sessionId, timestamp))
    }
  }
  return result
}
