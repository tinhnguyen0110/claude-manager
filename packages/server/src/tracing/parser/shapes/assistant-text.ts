/**
 * Extractor: assistant message content items where type === 'text'
 *
 * Emits an EventInsert per text item.
 */

import type { EventInsert } from '../../../db/schema.js'
import type { ParsedLine } from '../jsonl-incremental.js'

/**
 * Extract text content items from an assistant message content array.
 * Returns empty array if no text items found or message is absent.
 */
export function extractText(line: ParsedLine, sessionId: string): EventInsert[] {
  const msg = line.raw['message']
  if (typeof msg !== 'object' || msg === null) return []

  const content = (msg as Record<string, unknown>)['content']
  if (!Array.isArray(content)) return []

  const parentUuid = typeof line.raw['uuid'] === 'string' ? line.raw['uuid'] : null
  const timestamp =
    typeof line.raw['timestamp'] === 'string'
      ? new Date(line.raw['timestamp']).getTime()
      : Date.now()

  const result: EventInsert[] = []

  for (const item of content) {
    if (typeof item !== 'object' || item === null) continue
    const c = item as Record<string, unknown>
    if (c['type'] !== 'text') continue

    const text = typeof c['text'] === 'string' ? c['text'] : ''

    result.push({
      sessionId,
      eventType: 'assistant_text',
      payload: { text, parentUuid },
      createdAt: timestamp,
    } as EventInsert)
  }

  return result
}
