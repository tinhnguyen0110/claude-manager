/**
 * PulseDot — animated live indicator dot.
 *
 * 'live' status: green pulsing dot (CSS animation, no JS interval)
 * 'idle' status: static amber dot
 * prefers-reduced-motion: static dot regardless of status
 */

export type PulseDotStatus = 'live' | 'idle' | 'offline' | 'unknown'

const STATUS_COLOR: Record<PulseDotStatus, string> = {
  live: 'var(--ok)',
  idle: 'var(--warn)',
  offline: 'var(--err)',
  unknown: 'var(--ink-3)',
}

export interface PulseDotProps {
  status: PulseDotStatus
  size?: number
  'data-testid'?: string
}

export function PulseDot({ status, size = 8, 'data-testid': testId }: PulseDotProps) {
  const color = STATUS_COLOR[status]
  const isLive = status === 'live'

  return (
    <span
      data-testid={testId}
      data-pulse={isLive ? 'true' : undefined}
      aria-hidden="true"
      style={{
        display: 'inline-block',
        width: size,
        height: size,
        borderRadius: '50%',
        background: color,
        flexShrink: 0,
        // CSS pulse animation for live; static for others.
        // prefers-reduced-motion disables via [data-pulse] override in globals.css
        animation: isLive ? 'ccm-pulse 1.6s infinite' : 'none',
      }}
    />
  )
}
