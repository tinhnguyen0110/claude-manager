/**
 * format.ts — shared display helpers (Sprint 19A Bug 5).
 *
 * formatProjectName: converts raw projectPath → human-readable display name.
 * Problem: many projects have `repo` as the last segment, so `split('/').pop()`
 * returns the same string for unrelated projects.
 */

// Segments that are too generic to use alone as a project name
const GENERIC_SEGMENTS = new Set([
  'repo',
  'src',
  'app',
  'project',
  'projects',
  'workspaces',
  'workspace',
  'code',
  'dev',
  'work',
  'home',
  'local',
  'build',
  'dist',
])

/**
 * Convert a full project path to a concise, human-readable display name.
 *
 * Rules (applied in order):
 * 1. Null/empty → 'unknown'
 * 2. Strip UUID-like segments (subagent workspace paths) → use parent
 * 3. Last segment is generic → show `<parent>/<last>` for context
 * 4. Otherwise → last segment
 */
/**
 * Format a USD dollar amount for display (Sprint 24C).
 *
 * Rules:
 * - ≤ 0 or undefined → '—' (no misleading $0.00)
 * - Negative → '—' (defensive)
 * - ≥ $10,000 → abbreviated "$12.5k"
 * - ≥ $1,000 → comma-separated "$1,234"
 * - Otherwise → "$X.XX" with two decimal places
 */
/**
 * formatDuration — convert milliseconds to human-readable duration string (Sprint 80 T80-FE-5).
 * Examples: 500ms→"<1 min", 90000→"1 min", 7500000→"2h 5min", 300000000→"3d 11h"
 */
export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || ms < 0) return '—'
  const totalSec = Math.floor(ms / 1000)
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
 * formatSessionActivity — Sprint 90D: unified active/ended/empty label for a session.
 *
 * active + lastEventAt < 5min  → "Active now"
 * active + lastEventAt ≥ 5min  → "Active (Nm ago)" / "Active (Nh ago)"
 * active + lastEventAt = null  → "Active"
 * ended                        → "Ended N ago" (uses lastEventAt, falls back to endedAt)
 * empty                        → "(no activity)"
 * other                        → status string
 */
export function formatSessionActivity(
  status: string,
  lastEventAt: number | null | undefined,
  endedAt: number | null | undefined,
  tokenInputTotal?: number,
  tokenOutputTotal?: number,
): string {
  const now = Date.now()

  // Empty check: explicit 'empty' status, OR zero tokens when BOTH are explicitly provided
  const hasTokenData = tokenInputTotal !== undefined || tokenOutputTotal !== undefined
  if (
    status === 'empty' ||
    (hasTokenData && (tokenInputTotal ?? 0) === 0 && (tokenOutputTotal ?? 0) === 0)
  ) {
    return '(no activity)'
  }

  if (status === 'active') {
    if (lastEventAt == null) return 'Active'
    const diffMs = Math.max(0, now - lastEventAt)
    const mins = Math.floor(diffMs / 60_000)
    if (mins < 5) return 'Active now'
    if (mins < 60) return `Active (${mins}m ago)`
    const hours = Math.floor(mins / 60)
    if (hours < 24) return `Active (${hours}h ago)`
    // Cap at 30d for extreme clock skew / stale data
    const days = Math.min(Math.floor(hours / 24), 30)
    return `Active (${days}d ago)`
  }

  if (status === 'ended') {
    const anchor = lastEventAt ?? endedAt
    if (anchor == null) return 'Ended'
    const diffMs = Math.max(0, now - anchor)
    const mins = Math.floor(diffMs / 60_000)
    if (mins < 1) return 'Ended just now'
    if (mins < 60) return `Ended ${mins}m ago`
    const hours = Math.floor(mins / 60)
    if (hours < 24) return `Ended ${hours}h ago`
    const days = Math.min(Math.floor(hours / 24), 30)
    return `Ended ${days}d ago`
  }

  return status
}

/**
 * formatRelativeTime — "X min ago", "Xh ago", "Xd ago" for an epoch timestamp (Sprint 80 T80-FE-5).
 */
export function formatRelativeTime(ms: number | null | undefined): string {
  if (ms == null) return '—'
  const diff = Date.now() - ms
  if (diff < 0) return 'just now'
  const mins = Math.floor(diff / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

export function formatCurrency(dollars: number | null | undefined): string {
  if (dollars == null || dollars <= 0) return '—'
  if (dollars >= 10_000) return `$${(dollars / 1_000).toFixed(1)}k`
  if (dollars >= 1_000) return `$${Math.round(dollars).toLocaleString('en-US')}`
  return `$${dollars.toFixed(2)}`
}

export function formatProjectName(projectPath: string | null | undefined): string {
  if (!projectPath) return 'unknown'

  // Strip trailing slash and split
  const parts = projectPath.replace(/\/$/, '').split('/').filter(Boolean)
  if (parts.length === 0) return 'unknown'

  // Strip UUID-like workspace segments at the end (e.g. devcrew/.../73e96896-...)
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  const cleaned = [...parts]
  while (
    cleaned.length > 1 &&
    (uuidRe.test(cleaned[cleaned.length - 1] ?? '') || cleaned[cleaned.length - 1] === 'workspaces')
  ) {
    cleaned.pop()
  }

  const last = cleaned[cleaned.length - 1] ?? 'unknown'
  const parent = cleaned[cleaned.length - 2]

  // Generic last segment → include parent for context
  if (GENERIC_SEGMENTS.has(last) && parent && !GENERIC_SEGMENTS.has(parent)) {
    return `${parent}/${last}`
  }

  // If last is still generic and parent is also generic → use grandparent/parent/last
  if (GENERIC_SEGMENTS.has(last) && parent && GENERIC_SEGMENTS.has(parent)) {
    const grandparent = cleaned[cleaned.length - 3]
    if (grandparent) return `${grandparent}/${parent}/${last}`
  }

  return last
}
