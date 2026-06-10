/**
 * Line router: maps ParsedLine → DB insert records.
 *
 * Handles all line types observed in real fixtures (Sprint 8D T1):
 *   assistant, user, system, attachment, permission-mode, last-prompt,
 *   agent-setting, file-history-snapshot, ai-title, queue-operation
 *
 * Note on type aliases observed in fixtures:
 *   - Dispatch mentions 'custom-title' — fixtures show 'ai-title'. Both handled
 *     as meta passthrough under eventType 'meta_ai-title' / 'meta_custom-title'.
 *
 * Router does NOT:
 *   - Write to DB (that's T6 cold-start + T7 routes)
 *   - Extract sessionId from lines (caller provides it)
 *   - Correlate tool_use ↔ tool_result across lines (T8 scope)
 */

import type { EventInsert, ToolCallInsert, TaskInsert, SessionInsert } from '../../db/schema.js'
import type { ParsedLine } from './jsonl-incremental.js'
import { extractToolUse } from './shapes/assistant-tool-use.js'
import { extractText } from './shapes/assistant-text.js'
import { extractThinking } from './shapes/assistant-thinking.js'
import { extractTodoWriteFromLine } from './shapes/todowrite.js'
import { extractExitPlanModeFromLine, type ExitPlanModeInsert } from './shapes/exit-plan-mode.js'
import { extractCompactBoundary } from './shapes/system-compact.js'

// ─── Public types ────────────────────────────────────────────────────────────

export interface RouteOutcome {
  events: EventInsert[]
  toolCalls: ToolCallInsert[]
  tasks: TaskInsert[]
  /** Sprint 77 T77-BE-2: ExitPlanMode plan blocks (version assigned by db-writer). */
  plans: ExitPlanModeInsert[]
  sessionUpdate?: Partial<SessionInsert>
}

// ─── Timestamp helper ────────────────────────────────────────────────────────

function lineTimestamp(line: ParsedLine): number {
  return typeof line.raw['timestamp'] === 'string'
    ? new Date(line.raw['timestamp']).getTime()
    : Date.now()
}

// ─── Router ──────────────────────────────────────────────────────────────────

export function routeLine(line: ParsedLine, sessionId: string): RouteOutcome {
  const ts = lineTimestamp(line)
  const events: EventInsert[] = []
  const toolCalls: ToolCallInsert[] = []
  const tasks: TaskInsert[] = []
  const plans: ExitPlanModeInsert[] = []
  let sessionUpdate: Partial<SessionInsert> | undefined

  // Sprint 38B T38B-2: capture gitBranch from any line that carries it.
  // Claude Code adds "gitBranch":"main"/"HEAD"/etc. on user + assistant lines.
  // Last-write-wins: the most recent observed branch is the most useful display
  // (mid-session checkout updates the dashboard naturally).
  const gitBranch = line.raw['gitBranch']
  if (typeof gitBranch === 'string' && gitBranch.length > 0) {
    sessionUpdate = { ...(sessionUpdate ?? {}), gitBranch }
  }

  switch (line.type) {
    // ── user ────────────────────────────────────────────────────────────────
    case 'user': {
      events.push({
        sessionId,
        eventType: 'user_message',
        payload: line.raw as unknown,
        createdAt: ts,
      } as EventInsert)
      break
    }

    // ── assistant ───────────────────────────────────────────────────────────
    case 'assistant': {
      const msg = line.raw['message']
      const hasContent =
        typeof msg === 'object' &&
        msg !== null &&
        Array.isArray((msg as Record<string, unknown>)['content'])

      events.push({
        sessionId,
        eventType: 'assistant_message',
        payload: line.raw as unknown,
        createdAt: ts,
        byteOffset: line.byteOffset,
        sourceJsonlPath: null, // caller fills in if needed
      } as EventInsert)

      if (hasContent) {
        // Extract text blocks
        events.push(...extractText(line, sessionId))
        // Extract thinking blocks
        events.push(...extractThinking(line, sessionId))
        // Extract tool_use blocks (non-TodoWrite)
        const nonTodoToolCalls = extractToolUse(line, sessionId).filter(
          (tc) => tc.toolName !== 'TodoWrite',
        )
        toolCalls.push(...nonTodoToolCalls)
        // Extract TodoWrite tasks
        tasks.push(...extractTodoWriteFromLine(line, sessionId))
        // Sprint 77 T77-BE-2: extract ExitPlanMode plan blocks (replaces mcp__ui__present)
        plans.push(...extractExitPlanModeFromLine(line, sessionId))
      }
      break
    }

    // ── system ──────────────────────────────────────────────────────────────
    case 'system': {
      const subtype = typeof line.raw['subtype'] === 'string' ? line.raw['subtype'] : 'unknown'

      if (subtype === 'compact_boundary') {
        const ev = extractCompactBoundary(line, sessionId)
        if (ev) events.push(ev)
      } else {
        events.push({
          sessionId,
          eventType: `system_${subtype}`,
          payload: line.raw as unknown,
          createdAt: ts,
        } as EventInsert)
      }
      break
    }

    // ── meta passthrough types ───────────────────────────────────────────────
    // These types appear in real fixtures. They carry metadata, not conversation.
    // Stored as-is under eventType 'meta_<type>' for observability.
    case 'attachment':
    case 'permission-mode':
    case 'last-prompt':
    case 'agent-setting':
    case 'file-history-snapshot':
    case 'ai-title': // observed in fixtures
    case 'custom-title': // dispatch alias for ai-title
    case 'queue-operation': {
      events.push({
        sessionId,
        eventType: `meta_${line.type}`,
        payload: line.raw as unknown,
        createdAt: ts,
      } as EventInsert)
      break
    }

    // ── unknown / future types ───────────────────────────────────────────────
    default: {
      // Passthrough — don't drop unknown types. Claude Code may add new ones.
      events.push({
        sessionId,
        eventType: `unknown_${line.type}`,
        payload: line.raw as unknown,
        createdAt: ts,
      } as EventInsert)
      break
    }
  }

  const outcome: RouteOutcome = { events, toolCalls, tasks, plans }
  if (sessionUpdate !== undefined) outcome.sessionUpdate = sessionUpdate
  return outcome
}
