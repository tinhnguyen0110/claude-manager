/**
 * timeline-format.ts — shared helpers extracted from Timeline.tsx (Sprint 53A T53A-2).
 *
 * Includes:
 *   - Event shape helpers (refOf, eventTypeOf, payloadOf)
 *   - formatRelative: milliseconds → "M:SS.mmm"
 *   - summariseEvent: timeline event → human-readable summary
 *   - KIND_COLOR: event type → design token
 *   - computeBarWidths: tool call duration via durationMs or sequential fallback
 *
 * durationMs fallback note (Sprint 53A T53A-4 finding):
 *   Real DB tool_calls have durationMs = null (PostToolUse only, no start-time linkage).
 *   FE approximates: width = nextCall.createdAt - thisCall.createdAt.
 *   Last call: Date.now() - createdAt (active) or session.endedAt - createdAt (ended).
 */
import type { TimelineEntry, ToolCall } from '../../api/client'

// ─── Event shape helpers ──────────────────────────────────────────────────────

export interface EventRef {
  id?: number
  eventType?: string
  payload?: Record<string, unknown>
}

export function refOf(entry: TimelineEntry): EventRef {
  if (entry.ref == null || typeof entry.ref !== 'object') return {}
  return entry.ref as EventRef
}

export function eventTypeOf(entry: TimelineEntry): string {
  return refOf(entry).eventType ?? 'event'
}

export function payloadOf(entry: TimelineEntry): Record<string, unknown> {
  return refOf(entry).payload ?? {}
}

// ─── Time formatting ──────────────────────────────────────────────────────────

/** Format milliseconds as "M:SS.mmm" (e.g. "1:23.456") */
export function formatRelative(ms: number): string {
  if (ms < 0) return '0:00.000'
  const totalSec = ms / 1000
  const m = Math.floor(totalSec / 60)
  const s = Math.floor(totalSec % 60)
  const millis = Math.floor(ms % 1000)
  return `${m}:${String(s).padStart(2, '0')}.${String(millis).padStart(3, '0')}`
}

/** Format milliseconds as human-readable short string (e.g. "1.5s", "250ms") */
export function formatDurationShort(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`
  return `~${(ms / 1000).toFixed(1)}s`
}

// ─── Event summary ────────────────────────────────────────────────────────────

export function summariseEvent(entry: TimelineEntry): string {
  const t = eventTypeOf(entry)
  const p = payloadOf(entry)
  if (t === 'session_started') return 'Session started'
  if (t === 'session_ended') return 'Session ended'
  if (t === 'task_created') {
    const task = p['task'] as Record<string, unknown> | undefined
    return `Task created: ${String(task?.['title'] ?? p['title'] ?? '')}`
  }
  if (t === 'task_completed') {
    const task = p['task'] as Record<string, unknown> | undefined
    return `Task done: ${String(task?.['title'] ?? p['title'] ?? '')}`
  }
  if (t === 'tool_call') {
    const status = String(p['status'] ?? '')
    return `${String(p['toolName'] ?? 'tool')}${status ? ' ' + status : ''}`
  }
  if (t === 'user_prompt') return `User: ${String(p['prompt'] ?? '').slice(0, 80)}`
  if (t === 'plan_changed') return 'Plan updated'
  return t
}

// ─── Color map ────────────────────────────────────────────────────────────────

export const KIND_COLOR: Record<string, string> = {
  session_started: 'var(--accent)',
  session_ended: 'var(--ink-3)',
  task_created: 'var(--info)',
  task_completed: 'var(--ok)',
  tool_call: 'var(--c-bash)',
  user_prompt: 'var(--accent)',
  plan_changed: 'var(--info)',
}

export const SPEEDS = [1, 2, 4, 8] as const

export const TOOL_BAR_COLOR: Record<string, string> = {
  success: 'var(--ok)',
  error: 'var(--err)',
  blocked: 'var(--err)',
  pending: 'var(--warn)',
}

export function toolBarColor(status: string | undefined): string {
  return TOOL_BAR_COLOR[status ?? ''] ?? 'var(--ink-3)'
}

// ─── Sequential bar width calculation ─────────────────────────────────────────

export interface BarMetrics {
  /** x offset as % of total session duration (0–100) */
  xPct: number
  /** width as % of total session duration (0–100). Min 0.5 to keep visible */
  widthPct: number
  /** duration in ms — real from durationMs field, or sequential approximation */
  approxDurationMs: number
  /**
   * true = duration came from durationMs field (accurate)
   * false = sequential approximation (nextCall.createdAt - thisCall.createdAt)
   *
   * Sprint 69 T69-5: majority of rows now have real durationMs (backfill ran for
   * 3756 rows, avg 3383ms). Fallback still needed for very recent calls awaiting
   * tool_result, or pre-Sprint-69 orphan rows.
   */
  isSequential: boolean
}

/**
 * Compute bar x-position + width for each tool call.
 *
 * Priority:
 * 1. Use durationMs if non-null AND > 0 (real measured duration from DB)
 * 2. Otherwise: sequential fallback — width = nextCall.createdAt - thisCall.createdAt
 *    Last call: endMs - lastCall.createdAt (active → Date.now(), ended → session.endedAt)
 *
 * Sprint 53A T53A-4 discovery: all rows had durationMs=null (PostToolUse only, no FK).
 * Sprint 69 T69-5 update: backfill populated 3756 rows; most production calls now real.
 * Fallback remains for: durationMs=0, null (orphan rows, very recent unresolved calls).
 */
export function computeBarMetrics(
  toolCalls: ToolCall[],
  sessionStartMs: number,
  sessionEndMs: number,
): BarMetrics[] {
  if (toolCalls.length === 0) return []
  const totalDuration = Math.max(sessionEndMs - sessionStartMs, 1)

  return toolCalls.map((tc, i) => {
    const xMs = tc.createdAt - sessionStartMs
    const xPct = Math.max(0, Math.min(100, (xMs / totalDuration) * 100))

    // Duration: prefer real durationMs when available (Sprint 69 T69-5 — backfill populated most rows)
    let approxDurationMs: number
    let isSequential: boolean
    if (tc.durationMs != null && tc.durationMs > 0) {
      approxDurationMs = tc.durationMs
      isSequential = false
    } else {
      // Fallback: sequential gap (orphan rows, very recent unresolved calls, durationMs=0)
      const nextCall = toolCalls[i + 1]
      if (nextCall != null) {
        approxDurationMs = Math.max(0, nextCall.createdAt - tc.createdAt)
      } else {
        // Last call
        approxDurationMs = Math.max(0, sessionEndMs - tc.createdAt)
      }
      isSequential = true
    }

    const widthPct = Math.max(0.5, Math.min(100 - xPct, (approxDurationMs / totalDuration) * 100))

    return { xPct, widthPct, approxDurationMs, isSequential }
  })
}
