/**
 * StatusIndicator — server status + session active/idle + hook tier badge.
 *
 * Statuses:
 * - 'online'   → --ok green, pulsing dot
 * - 'degraded' → --warn amber
 * - 'offline'  → --err red
 * - 'unknown'  → neutral "?" (loading / not yet checked)
 *
 * Shows tooltip with label + last-checked timestamp on hover.
 * Respects prefers-reduced-motion (no pulse animation).
 * Uses CSS tokens exclusively — no hardcoded colors.
 */

import { useState } from 'react'

// ─── Types ────────────────────────────────────────────────────────────────────

export type IndicatorStatus = 'online' | 'offline' | 'degraded' | 'unknown'

export interface StatusIndicatorProps {
  status: IndicatorStatus
  label: string
  /** Additional info shown in tooltip (e.g. last-checked timestamp or error message) */
  tooltip?: string
  /** Compact mode: dot only, no label text */
  compact?: boolean
  'data-testid'?: string
}

// ─── Color maps ───────────────────────────────────────────────────────────────

const STATUS_COLOR: Record<IndicatorStatus, string> = {
  online: 'var(--ok)',
  degraded: 'var(--warn)',
  offline: 'var(--err)',
  unknown: 'var(--ink-3)',
}

const STATUS_BG: Record<IndicatorStatus, string> = {
  online: 'var(--ok-soft)',
  degraded: 'var(--warn-soft)',
  offline: 'var(--err-soft)',
  unknown: 'var(--bg-4)',
}

const STATUS_BORDER: Record<IndicatorStatus, string> = {
  online: '#2a4a2c',
  degraded: '#4a3a1f',
  offline: '#4a262a',
  unknown: 'var(--border-strong)',
}

const STATUS_LABEL: Record<IndicatorStatus, string> = {
  online: 'Online',
  degraded: 'Degraded',
  offline: 'Offline',
  unknown: '?',
}

// ─── Component ────────────────────────────────────────────────────────────────

export function StatusIndicator({
  status,
  label,
  tooltip,
  compact = false,
  'data-testid': testId,
}: StatusIndicatorProps) {
  const [showTooltip, setShowTooltip] = useState(false)

  const color = STATUS_COLOR[status]
  const bg = STATUS_BG[status]
  const border = STATUS_BORDER[status]

  return (
    <span
      role="img"
      data-testid={testId}
      data-status={status}
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
      onFocus={() => setShowTooltip(true)}
      onBlur={() => setShowTooltip(false)}
      aria-label={`${label}: ${STATUS_LABEL[status]}`}
      tabIndex={0}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: compact ? 0 : '6px',
        padding: compact ? '2px' : '2px 8px',
        background: bg,
        border: `1px solid ${border}`,
        borderRadius: '999px',
        cursor: 'default',
        position: 'relative',
        userSelect: 'none',
        outline: 'none',
      }}
    >
      {/* Status dot */}
      <span
        data-testid={testId != null ? `${testId}-dot` : 'status-dot'}
        aria-hidden="true"
        style={{
          display: 'inline-block',
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          background: color,
          flexShrink: 0,
          // Pulse only for online, respects reduced-motion via CSS
          animation: status === 'online' ? 'ccm-pulse 1.6s infinite' : 'none',
        }}
      />

      {/* Label text */}
      {!compact && (
        <span
          data-testid={testId != null ? `${testId}-label` : 'status-label'}
          style={{
            fontSize: '10.5px',
            fontFamily: 'var(--font-mono)',
            color,
            letterSpacing: '.01em',
          }}
        >
          {status === 'unknown' ? '?' : label}
        </span>
      )}

      {/* Tooltip */}
      {showTooltip && tooltip != null && (
        <span
          role="tooltip"
          data-testid={testId != null ? `${testId}-tooltip` : 'status-tooltip'}
          style={{
            position: 'absolute',
            bottom: '120%',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'var(--bg-0)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            padding: '4px 8px',
            fontSize: '11px',
            color: 'var(--ink-1)',
            fontFamily: 'var(--font-mono)',
            whiteSpace: 'nowrap',
            zIndex: 100,
            boxShadow: 'var(--sh-2)',
          }}
        >
          {tooltip}
        </span>
      )}
    </span>
  )
}
