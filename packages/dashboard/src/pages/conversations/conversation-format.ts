/**
 * conversation-format.ts — helpers for Conversations tab (Sprint 72 T72-2 extraction).
 */

export function encodeProjectPath(absPath: string): string {
  return absPath.replace(/[/\\:_]/g, '-')
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
}

export function formatRelTime(iso: string): string {
  const ms = new Date(iso).getTime()
  if (!ms) return '—'
  const diff = Date.now() - ms
  if (diff < 60_000) return 'just now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`
  return `${Math.floor(diff / 86_400_000)}d ago`
}

export const ROLE_COLORS: Record<string, string> = {
  user: 'var(--info)',
  assistant: 'var(--accent)',
  system: 'var(--ink-3)',
  tool: 'var(--c-bash)',
  unknown: 'var(--ink-4)',
}
