/**
 * StatTile — reusable KPI card primitive (Sprint 51 — extracted from GlobalStats.tsx).
 *
 * Features:
 * - When `onClick` provided: renders as <button> with focus ring + keyboard activation (a11y)
 * - When `loading` is true: renders animated shimmer skeleton instead of "—" placeholder
 * - `delta` + `deltaDir` for trend lines below value
 * - `children` slot for custom content (e.g. streaming pill)
 *
 * exactOptionalPropertyTypes: optional props use conditional spread at call sites.
 * Design tokens: var(--bg-2), var(--border), var(--r-3), var(--ink-*), var(--ok), var(--err), var(--warn)
 */
import type { ReactNode, CSSProperties } from 'react'
import { TokenCounter } from './animations/TokenCounter'

export interface StatTileProps {
  label: string
  /** String or ReactNode — when ReactNode, numericValue is ignored (no TokenCounter wrap). */
  value: string | ReactNode
  numericValue?: number
  unit?: string
  delta?: string
  deltaDir?: 'up' | 'down' | 'warn' | 'neutral'
  loading?: boolean
  testId?: string
  /** When provided, card renders as <button> and executes on click */
  onClick?: () => void
  /** aria-label for the button (screen readers) */
  ariaLabel?: string
  children?: ReactNode
}

// ─── Shimmer skeleton bone ─────────────────────────────────────────────────────

function StatSkeleton() {
  return (
    <div
      aria-busy="true"
      data-testid="stat-skeleton"
      style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}
    >
      <span
        style={{
          position: 'absolute',
          width: '1px',
          height: '1px',
          padding: 0,
          margin: '-1px',
          overflow: 'hidden',
          clip: 'rect(0,0,0,0)',
          whiteSpace: 'nowrap',
          border: 0,
        }}
      >
        Loading…
      </span>
      {/* Value skeleton — matches 22px height of the value row */}
      <span
        className="skeleton"
        style={{
          display: 'block',
          width: '72px',
          height: '28px',
          borderRadius: 'var(--r-1)',
        }}
      />
      {/* Sub-line skeleton */}
      <span
        className="skeleton"
        style={{
          display: 'block',
          width: '100px',
          height: '12px',
          borderRadius: 'var(--r-1)',
        }}
      />
    </div>
  )
}

// ─── Card container styles ─────────────────────────────────────────────────────

const cardBase: CSSProperties = {
  background: 'var(--bg-2)',
  border: '1px solid var(--border)',
  borderRadius: 'var(--r-3)',
  padding: '12px 14px',
  display: 'flex',
  flexDirection: 'column',
  gap: '4px',
  textAlign: 'left',
}

const buttonExtra: CSSProperties = {
  cursor: 'pointer',
  width: '100%',
  fontFamily: 'inherit',
  backgroundColor: 'transparent',
  outline: 'none',
}

// ─── Inner body (always rendered the same regardless of wrapper element) ──────

function StatTileBody({
  label,
  value,
  numericValue,
  unit,
  delta,
  deltaDir,
  loading,
  testId,
  children,
}: {
  label: string
  value: string | ReactNode
  numericValue: number | undefined
  unit: string | undefined
  delta: string | undefined
  deltaDir: 'up' | 'down' | 'warn' | 'neutral' | undefined
  loading: boolean
  testId: string | undefined
  children: ReactNode
}) {
  return (
    <>
      <div
        style={{
          fontSize: '10.5px',
          textTransform: 'uppercase',
          letterSpacing: '.08em',
          color: 'var(--ink-3)',
          fontWeight: 500,
        }}
      >
        {label}
      </div>

      {loading ? (
        <StatSkeleton />
      ) : (
        <div
          style={{
            fontSize: '22px',
            fontWeight: 600,
            fontFamily: 'var(--font-mono)',
            color: 'var(--ink-0)',
            letterSpacing: '-.01em',
            display: 'flex',
            alignItems: 'baseline',
            gap: '4px',
          }}
        >
          {numericValue != null ? (
            <TokenCounter
              value={numericValue}
              {...(testId != null ? { 'data-testid': `${testId}-counter` } : {})}
            />
          ) : (
            value
          )}
          {unit != null && (
            <span style={{ fontSize: '12px', color: 'var(--ink-3)', fontWeight: 500 }}>{unit}</span>
          )}
        </div>
      )}

      {/* Extra content slot (e.g. streaming pill) — only when not loading */}
      {!loading && children}

      {/* Trend delta */}
      {!loading && delta != null && (
        <div
          style={{
            fontSize: '11px',
            fontFamily: 'var(--font-mono)',
            color:
              deltaDir === 'up'
                ? 'var(--ok)'
                : deltaDir === 'down'
                  ? 'var(--err)'
                  : deltaDir === 'warn'
                    ? 'var(--warn)'
                    : 'var(--ink-2)',
          }}
        >
          {delta}
        </div>
      )}
    </>
  )
}

// ─── StatTile ─────────────────────────────────────────────────────────────────

export function StatTile({
  label,
  value,
  numericValue,
  unit,
  delta,
  deltaDir,
  loading = false,
  testId,
  onClick,
  ariaLabel,
  children,
}: StatTileProps) {
  const body = (
    <StatTileBody
      label={label}
      value={value}
      numericValue={numericValue}
      unit={unit}
      delta={delta}
      deltaDir={deltaDir}
      loading={loading}
      testId={testId}
    >
      {children}
    </StatTileBody>
  )

  if (onClick != null) {
    return (
      <button
        type="button"
        data-testid={testId}
        aria-label={ariaLabel ?? label}
        onClick={onClick}
        style={{ ...cardBase, ...buttonExtra }}
        onMouseEnter={(e) => {
          ;(e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--ink-3)'
        }}
        onMouseLeave={(e) => {
          ;(e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--border)'
        }}
        onFocus={(e) => {
          ;(e.currentTarget as HTMLButtonElement).style.outline = '2px solid var(--ok)'
          ;(e.currentTarget as HTMLButtonElement).style.outlineOffset = '2px'
        }}
        onBlur={(e) => {
          ;(e.currentTarget as HTMLButtonElement).style.outline = 'none'
        }}
      >
        {body}
      </button>
    )
  }

  return (
    <div data-testid={testId} style={cardBase}>
      {body}
    </div>
  )
}
