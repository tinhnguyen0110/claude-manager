/**
 * task-format.ts — display helpers for TaskBoard (Sprint 54 T54-2 extraction).
 * Extracted from TaskBoard.tsx. Kept separate from session-format.ts
 * (tasks have startedAt/completedAt semantics distinct from sessions).
 */
import type { ProjectTask } from '../../api/client'

/** Relative time string from epoch ms ("just now", "5m ago", "2h ago", "3d ago"). */
export function relTime(ms: number | null | undefined): string {
  if (ms == null) return '—'
  const diff = Date.now() - ms
  if (diff < 60_000) return 'just now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`
  return `${Math.floor(diff / 86_400_000)}d ago`
}

/** Sprint 41 T41-3: task duration MM:SS or HH:MM matching template s04. */
export function taskDuration(task: ProjectTask): string {
  if (task.startedAt == null) return '—'
  const end = task.completedAt ?? Date.now()
  const secs = Math.floor((end - task.startedAt) / 1000)
  if (secs < 0) return '—'
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  if (h > 0) return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

/** Absolute timestamp formatted as "May 6, 02:30 PM". */
export function absTime(ms: number | null | undefined): string {
  if (ms == null) return '—'
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Truncate string to n chars with ellipsis. */
export function truncate(s: string | undefined, n: number): string {
  if (!s) return ''
  return s.length > n ? s.slice(0, n) + '…' : s
}

/** Number of days since createdAt. Returns null if createdAt is undefined. */
export function ageDays(createdAt: number | null | undefined): number | null {
  if (createdAt == null) return null
  return Math.floor((Date.now() - createdAt) / 86_400_000)
}
