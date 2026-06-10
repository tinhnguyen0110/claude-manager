/**
 * plan-format.ts — date helpers for Plans tab (Sprint 55 T55-2 extraction).
 * Extracted verbatim from Plans.tsx.
 */

export function relTime(ms: number): string {
  const diff = Date.now() - ms
  if (diff < 60_000) return 'just now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`
  return `${Math.floor(diff / 86_400_000)}d ago`
}

export function absTime(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * Word count from markdown content. Returns 0 for empty/whitespace-only content.
 * Split on whitespace, filter empty strings.
 */
export function wordCount(content: string | null | undefined): number {
  if (!content?.trim()) return 0
  return content.trim().split(/\s+/).filter(Boolean).length
}

/**
 * Format word count for display — "1,234 words" or "0 words"
 */
export function formatWordCount(count: number): string {
  return `${count.toLocaleString('en-US')} word${count !== 1 ? 's' : ''}`
}
