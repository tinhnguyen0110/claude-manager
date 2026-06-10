/**
 * Sprint 18 T18-1 — Standalone JSONL plan extractor.
 * Sprint 77 T77-BE-1: updated to use ExitPlanMode (replaces mcp__ui__present).
 *
 * Reads an entire JSONL transcript file and extracts all ExitPlanMode plan
 * blocks in chronological order. Returns PlanInsert[] with version numbers
 * assigned starting from `startingVersion` (default 1).
 *
 * Used by:
 *   - Boot-time backfill (server.ts T18-1 block)
 *   - Integration tests
 *   - Sprint 77 backfill script
 *
 * Defensive cases:
 *   - File not readable → throws (caller catches)
 *   - Malformed JSONL line → skipped, processing continues
 *   - Non-ExitPlanMode tool_use → skipped
 *   - Empty input.plan → skipped
 */

import { readFileSync } from 'node:fs'
import type { PlanInsert } from '../../db/schema.js'
import { extractExitPlanMode } from '../parser/shapes/exit-plan-mode.js'

/**
 * Parse an entire JSONL file and extract ExitPlanMode plan entries.
 *
 * @param jsonlPath       Absolute path to the session JSONL file
 * @param sessionId       Session ID (used as PlanInsert.sessionId)
 * @param startingVersion Version number for the first extracted plan (default 1).
 *                        Set to `existingPlanCount + 1` when plans already exist in DB.
 * @returns Ordered array of PlanInsert[] with version assigned from startingVersion
 */
export function extractPlansFromJSONL(
  jsonlPath: string,
  sessionId: string,
  startingVersion = 1,
): PlanInsert[] {
  const content = readFileSync(jsonlPath, 'utf-8')
  const lines = content.split('\n')
  const result: PlanInsert[] = []
  let version = startingVersion

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue

    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(line) as Record<string, unknown>
    } catch {
      continue // skip malformed JSONL line
    }

    // Only process assistant lines — ExitPlanMode is always a tool_use in assistant
    if (parsed['type'] !== 'assistant') continue

    const msg = parsed['message']
    if (typeof msg !== 'object' || msg === null) continue

    const messageContent = (msg as Record<string, unknown>)['content']
    if (!Array.isArray(messageContent)) continue

    const lineTimestamp =
      typeof parsed['timestamp'] === 'string' ? new Date(parsed['timestamp']).getTime() : Date.now()

    for (const item of messageContent) {
      if (typeof item !== 'object' || item === null) continue
      const plan = extractExitPlanMode(item as Record<string, unknown>, sessionId, lineTimestamp)
      if (plan !== null) {
        result.push({
          id: plan.id,
          sessionId: plan.sessionId,
          content: plan.content,
          planFilePath: plan.planFilePath,
          source: plan.source,
          createdAt: plan.createdAt,
          version,
        })
        version++
      }
    }
  }

  return result
}
