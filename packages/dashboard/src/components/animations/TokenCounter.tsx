/**
 * TokenCounter — animated number that count-up/down over 600ms when value changes.
 *
 * Features:
 * - 600ms ease-out animation (no layout jump — fixed-width via monospace font)
 * - Handles negative deltas (animates down)
 * - Large values: 1_000 → 1k, 1_000_000 → 1M, 1_000_000_000 → 1B
 * - Mid-flight cancellation: new value arrives → cancel + restart from current
 * - prefers-reduced-motion → instant render (via CSS var --token-counter-duration)
 * - Accessible: aria-label with actual numeric value
 */

import { useEffect, useRef, useState } from 'react'

// ─── Value formatting ──────────────────────────────────────────────────────────

export function formatTokenValue(n: number): string {
  const abs = Math.abs(n)
  if (abs >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (abs >= 10_000) return `${(n / 1_000).toFixed(1)}k`
  return n.toLocaleString()
}

// ─── Reduced-motion detection ──────────────────────────────────────────────────

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// ─── Easing ───────────────────────────────────────────────────────────────────

function easeOut(t: number): number {
  return 1 - Math.pow(1 - t, 3) // cubic ease-out
}

// ─── Component ────────────────────────────────────────────────────────────────

export interface TokenCounterProps {
  value: number
  /** Duration in ms. Defaults to 600 (overridden to 0 by reduced-motion). */
  duration?: number
  /** Extra class on the wrapper span */
  className?: string
  /** Optional unit suffix (e.g. "k", " tokens") */
  unit?: string
  'data-testid'?: string
}

export function TokenCounter({
  value,
  duration = 600,
  className,
  unit,
  'data-testid': testId,
}: TokenCounterProps) {
  const [displayValue, setDisplayValue] = useState(value)
  const prevValueRef = useRef(value)
  const rafRef = useRef<number | null>(null)
  const startTimeRef = useRef<number | null>(null)
  const startDisplayRef = useRef(value)

  useEffect(() => {
    const from = prevValueRef.current
    const to = value
    prevValueRef.current = value

    if (from === to) return

    // Respect reduced-motion — instant update
    if (prefersReducedMotion() || duration === 0) {
      setDisplayValue(to)
      return
    }

    // Cancel any in-flight animation
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current)
    }

    // Start new animation from current displayed value
    const fromDisplay = displayValue
    startDisplayRef.current = fromDisplay
    startTimeRef.current = null

    const animate = (timestamp: number) => {
      if (startTimeRef.current == null) startTimeRef.current = timestamp
      const elapsed = timestamp - startTimeRef.current
      const progress = Math.min(elapsed / duration, 1)
      const eased = easeOut(progress)

      const current = fromDisplay + (to - fromDisplay) * eased
      setDisplayValue(Math.round(current))

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(animate)
      } else {
        setDisplayValue(to) // land exactly on target
        rafRef.current = null
      }
    }

    rafRef.current = requestAnimationFrame(animate)

    return () => {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration])

  return (
    <span
      role="img"
      data-testid={testId}
      aria-label={`${value.toLocaleString()}${unit != null ? ` ${unit}` : ''}`}
      className={className}
      style={{
        fontFamily: 'var(--font-mono)',
        fontVariantNumeric: 'tabular-nums',
        display: 'inline-block',
        minWidth: '4ch',
        textAlign: 'right',
      }}
    >
      {formatTokenValue(displayValue)}
      {unit != null && (
        <span style={{ fontSize: '0.8em', color: 'var(--ink-3)', marginLeft: '1px' }}>{unit}</span>
      )}
    </span>
  )
}
