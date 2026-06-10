/**
 * session-format.ts — shared session display helpers (Sprint 52A — T52A-3).
 *
 * Extracted from Sessions.tsx, ActiveSessionsCards.tsx, RecentSessionsList.tsx
 * where formatDuration + agentRoleStyle were duplicated 3 ways.
 *
 * formatDuration unification:
 *   - old ActiveSessionsCards: formatDuration(startedAtMs) — single arg, uses Date.now()
 *   - old Sessions.tsx + RecentSessionsList: formatDuration(startMs, endMs?) — two-arg form
 *   - consolidated: formatDuration(startMs, endMs?) — endMs defaults to Date.now() when omitted
 *     (single-arg callers work unchanged)
 */

/**
 * Format elapsed duration as HH:MM:SS.
 * If endMs is omitted, uses Date.now() (for live/active sessions).
 */
/**
 * Format session duration in human-friendly form (Sprint 80 T80-FE-5 update).
 * endMs=null means session is still active → use Date.now().
 * Examples: 45s→"<1 min", 90000ms→"1 min", 7500000ms→"2h 5min", 259200000ms→"3d"
 */
export function formatDuration(startMs: number, endMs?: number | null): string {
  const elapsedMs = (endMs ?? Date.now()) - startMs
  if (elapsedMs < 0) return '<1 min'
  const totalSec = Math.floor(elapsedMs / 1000)
  if (totalSec < 60) return '<1 min'
  const totalMin = Math.floor(totalSec / 60)
  if (totalMin < 60) return `${totalMin} min`
  const hours = Math.floor(totalMin / 60)
  const mins = totalMin % 60
  if (hours < 24) return mins > 0 ? `${hours}h ${mins}min` : `${hours}h`
  const days = Math.floor(hours / 24)
  const remHours = hours % 24
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`
}

/**
 * Relative time string ("45s ago", "3m ago", "2h ago", "1d ago").
 * Used for last-event time display in ActiveSessionsCards.
 */
export function formatAgo(eventMs: number): string {
  const elapsed = Date.now() - eventMs
  const secs = Math.floor(elapsed / 1000)
  if (secs < 60) return `${secs}s ago`
  const mins = Math.floor(secs / 60)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  return `${days}d ago`
}

/** Short time format: HH:MM */
export function formatTime(ms: number): string {
  return new Date(ms).toLocaleString(undefined, { hour: '2-digit', minute: '2-digit' })
}

export interface AgentRoleStyle {
  label: string
  color: string
}

/**
 * Sprint 39 T39-4: agent role → short label + accent color.
 * Returns null for sessions with no agentRole.
 */
export function agentRoleStyle(role?: string | null): AgentRoleStyle | null {
  if (!role) return null
  const map: Record<string, AgentRoleStyle> = {
    architect: { label: 'arch', color: 'var(--accent)' },
    be: { label: 'be', color: 'var(--info)' },
    fe: { label: 'fe', color: 'var(--c-edit)' },
    tester: { label: 'test', color: 'var(--ok)' },
    designer: { label: 'design', color: 'var(--c-glob)' },
  }
  return map[role] ?? { label: role.slice(0, 6), color: 'var(--ink-2)' }
}
