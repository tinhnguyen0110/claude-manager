/**
 * SaveBanner — inline success/error feedback for settings Save actions (Sprint 11).
 *
 * Replaces a `useToast` primitive that does not exist in this codebase.
 * Mirrors the pattern from HookBuilder save-success block.
 * Auto-dismisses after `autoDismissMs` (default 4000) on success.
 */
import { useEffect } from 'react'

export interface SaveBannerState {
  kind: 'success' | 'error'
  message: string
}

export interface SaveBannerProps {
  state: SaveBannerState | null
  onDismiss: () => void
  /** Auto-dismiss success banners after N ms. Default 4000. Set 0 to disable. */
  autoDismissMs?: number
  'data-testid'?: string
}

export function SaveBanner({
  state,
  onDismiss,
  autoDismissMs = 4000,
  'data-testid': testId,
}: SaveBannerProps) {
  useEffect(() => {
    if (state?.kind !== 'success' || autoDismissMs === 0) return
    const t = setTimeout(onDismiss, autoDismissMs)
    return () => clearTimeout(t)
  }, [state, autoDismissMs, onDismiss])

  if (state == null) return null

  const isSuccess = state.kind === 'success'
  return (
    <div
      data-testid={testId ?? 'save-banner'}
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        padding: '10px 14px',
        marginBottom: '12px',
        background: isSuccess ? 'var(--ok-soft)' : 'var(--err-soft)',
        border: `1px solid ${isSuccess ? '#2a4a2c' : '#4a262a'}`,
        borderRadius: 'var(--r-3)',
        fontSize: '12px',
        color: isSuccess ? 'var(--ok)' : 'var(--err)',
      }}
    >
      <span>{isSuccess ? '✓' : '✗'}</span>
      <span style={{ flex: 1 }}>{state.message}</span>
      <button
        onClick={onDismiss}
        aria-label="Dismiss"
        style={{
          background: 'transparent',
          border: 'none',
          color: isSuccess ? 'var(--ok)' : 'var(--err)',
          cursor: 'pointer',
          fontSize: '14px',
          padding: '0 2px',
        }}
      >
        ✕
      </button>
    </div>
  )
}
