/**
 * Extractor: system lines where subtype === 'compact_boundary'
 *
 * Real fixture (postcompact-boundary.jsonl) confirms compactMetadata shape:
 *   { trigger, preTokens, postTokens, durationMs, preCompactDiscoveredTools[], preservedSegment }
 *
 * `postTokens` and `preservedSegment` are optional (only in "manual" trigger variant
 * and depending on Claude Code version; parser keeps them if present).
 *
 * Emits a single EventInsert with full compactMetadata preserved.
 */

import type { EventInsert } from '../../../db/schema.js'
import type { ParsedLine } from '../jsonl-incremental.js'

/**
 * Extract compact_boundary event from a system line.
 * Returns null if line is not a system/compact_boundary.
 */
export function extractCompactBoundary(line: ParsedLine, sessionId: string): EventInsert | null {
  if (line.type !== 'system') return null
  if (line.raw['subtype'] !== 'compact_boundary') return null

  const compactMetadata = line.raw['compactMetadata']
  const timestamp =
    typeof line.raw['timestamp'] === 'string'
      ? new Date(line.raw['timestamp']).getTime()
      : Date.now()

  return {
    sessionId,
    eventType: 'compact_boundary',
    payload: compactMetadata ?? {},
    createdAt: timestamp,
  } as EventInsert
}
