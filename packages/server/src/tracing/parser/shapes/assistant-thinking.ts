/**
 * Extractor: assistant message content items where type === 'thinking'
 *
 * Real fixture observation: `thinking` field is often empty string
 * (post-submit redaction). `signature` is always present.
 *
 * Emits an EventInsert per thinking item.
 */

import type { EventInsert } from '../../../db/schema.js'
import type { ParsedLine } from '../jsonl-incremental.js'

/**
 * Extract thinking content items from an assistant message content array.
 */
export function extractThinking(line: ParsedLine, sessionId: string): EventInsert[] {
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
    if (c['type'] !== 'thinking') continue

    // `thinking` may be empty string (redacted post-submit) — preserve as-is
    const thinking = typeof c['thinking'] === 'string' ? c['thinking'] : ''
    const signature = typeof c['signature'] === 'string' ? c['signature'] : null

    result.push({
      sessionId,
      eventType: 'assistant_thinking',
      payload: { thinking, signature, parentUuid },
      createdAt: timestamp,
    } as EventInsert)
  }

  return result
}
