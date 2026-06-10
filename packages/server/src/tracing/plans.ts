/**
 * Plans extractor — extracts plan snapshots from a session's JSONL transcript.
 *
 * Source: TodoWrite tool_use entries in assistant lines.
 *   Each TodoWrite call = one plan snapshot (full replacement of todo list).
 *
 * mcp__ui__present plan extraction: DEFERRED to Sprint 8F.
 *   No real fixtures exist for this tool as of 2026-05-03.
 *   Per CLAUDE.md §3 blocker rule: speculative shape extraction not allowed.
 *   // TODO Sprint 8F: add mcp__ui__present extractor once fixture captured.
 *
 * Transcript path resolution:
 *   1. Query file_cursors table for cursor rows matching sessionId (basename)
 *      filtered to parent transcripts (not subagents/).
 *   2. Fall back to events.source_jsonl_path if no cursor row found.
 *   3. Return empty if no path found.
 *
 * Defensive cases:
 * - Session not found → 404 (handled by route)
 * - No transcript path → return [] + 200
 * - File not on disk → return [] + log warning
 * - Path traversal in jsonl_path → rejected (only paths from our DB allowed)
 * - Large transcript → parseIncremental handles streaming
 */

import { eq, isNull, not, sql } from 'drizzle-orm'
import { basename } from 'node:path'
import type { CcmDb } from '../db/index.js'
import type { CcmLogger } from '../logging.js'
import { events, fileCursors } from '../db/schema.js'
import { parseIncremental } from './parser/jsonl-incremental.js'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface PlanBlock {
  type: 'todo'
  content: string
  status: 'pending' | 'in_progress' | 'completed'
  activeForm: string | null
  rawIndex: number
}

export interface Plan {
  id: string // plan_<sessionId>_<index>
  sessionId: string
  source: 'TodoWrite' // mcp__ui__present deferred to Sprint 8F
  createdAt: number
  lineUuid: string | null
  blocks: PlanBlock[]
}

// ─── Transcript path resolution ───────────────────────────────────────────────

/**
 * Finds the parent transcript path for a session.
 * Uses file_cursors (canonical source) then falls back to events.source_jsonl_path.
 */
export function resolveTranscriptPath(db: CcmDb, sessionId: string): string | null {
  // 1. Check file_cursors: find a cursor whose basename (without .jsonl) = sessionId
  //    and is NOT a subagent companion file
  const cursorRow = db
    .select({ jsonlPath: fileCursors.jsonlPath })
    .from(fileCursors)
    .where(
      sql`${fileCursors.jsonlPath} LIKE ${'%/' + sessionId + '.jsonl'}
          AND ${fileCursors.jsonlPath} NOT LIKE '%/subagents/%'`,
    )
    .get()

  if (cursorRow?.jsonlPath) return cursorRow.jsonlPath

  // 2. Fall back to events.source_jsonl_path (tracing-derived events)
  const eventRow = db
    .select({ sourceJsonlPath: events.sourceJsonlPath })
    .from(events)
    .where(
      sql`${events.sessionId} = ${sessionId}
          AND ${events.sourceJsonlPath} IS NOT NULL
          AND ${events.sourceJsonlPath} NOT LIKE '%/subagents/%'`,
    )
    .limit(1)
    .get()

  return eventRow?.sourceJsonlPath ?? null
}

// ─── Plans extraction ─────────────────────────────────────────────────────────

function mapBlockStatus(raw: unknown): 'pending' | 'in_progress' | 'completed' {
  if (raw === 'completed') return 'completed'
  if (raw === 'in_progress') return 'in_progress'
  return 'pending'
}

/**
 * Parse transcript JSONL and extract TodoWrite plan snapshots.
 * Returns chronologically ordered plans (by line order in transcript).
 */
export async function extractPlansFromTranscript(
  transcriptPath: string,
  sessionId: string,
  logger: CcmLogger,
): Promise<Plan[]> {
  let parseResult
  try {
    parseResult = await parseIncremental(transcriptPath, { byteOffset: 0, lastSeenSize: 0 })
  } catch (err: unknown) {
    if (err instanceof Error && err.message.startsWith('JSONL_NOT_FOUND')) {
      logger.warn({ transcriptPath, sessionId }, 'plans: transcript file not found on disk')
      return []
    }
    throw err
  }

  const plans: Plan[] = []
  let planIndex = 0

  for (const line of parseResult.lines) {
    if (line.type !== 'assistant') continue

    const msg = line.raw['message']
    if (typeof msg !== 'object' || msg === null) continue

    const content = (msg as Record<string, unknown>)['content']
    if (!Array.isArray(content)) continue

    const timestamp =
      typeof line.raw['timestamp'] === 'string'
        ? new Date(line.raw['timestamp']).getTime()
        : Date.now()

    for (const item of content) {
      if (typeof item !== 'object' || item === null) continue
      const c = item as Record<string, unknown>

      if (c['type'] !== 'tool_use' || c['name'] !== 'TodoWrite') continue

      const input = c['input']
      if (typeof input !== 'object' || input === null) continue

      const todos = (input as Record<string, unknown>)['todos']
      if (!Array.isArray(todos)) continue

      const blocks: PlanBlock[] = []
      for (let i = 0; i < todos.length; i++) {
        const todo = todos[i] as Record<string, unknown>
        if (typeof todo !== 'object' || todo === null) continue

        blocks.push({
          type: 'todo',
          content: typeof todo['content'] === 'string' ? todo['content'] : `Todo ${i + 1}`,
          status: mapBlockStatus(todo['status']),
          activeForm: typeof todo['activeForm'] === 'string' ? todo['activeForm'] : null,
          rawIndex: i,
        })
      }

      if (blocks.length === 0) continue

      plans.push({
        id: `plan_${sessionId}_${planIndex}`,
        sessionId,
        source: 'TodoWrite',
        createdAt: timestamp,
        lineUuid: line.uuid,
        blocks,
      })
      planIndex++
    }
  }

  return plans
}
