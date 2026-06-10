/**
 * RangeSelector — 1d/7d/14d/30d/90d/All quick range buttons (Sprint 67 T67-5, Sprint 75 T75-4 +1d, Sprint 76A T76A-FE-1 +All).
 * data-testid="analytics-range-{N}d" per numeric button, "analytics-range-all" for All.
 */

export type RangeValue = 1 | 7 | 14 | 30 | 90 | 'all'
const VALID_DAYS = new Set([1, 7, 14, 30, 90])

/** T76A-FE-4: Centralized URL-param → RangeValue parser. Used by Analytics.tsx + Dashboard.tsx. */
export function parseRangeParam(raw: string | null, defaultRange: RangeValue = 7): RangeValue {
  if (raw === 'all') return 'all'
  const n = parseInt(raw ?? '', 10)
  if (!isNaN(n) && VALID_DAYS.has(n)) return n as RangeValue
  return defaultRange
}

/** Convert RangeValue to sinceMs for API calls. 'all' → sinceMs=1 (epoch+1ms, avoids exact-0 issues). */
export function rangeToSinceMs(range: RangeValue, nowMs = Date.now()): number {
  if (range === 'all') return 1
  return nowMs - range * 24 * 3600 * 1000
}

/** Human-readable label for a range value. */
export function rangeLabel(range: RangeValue): string {
  if (range === 'all') return '(all)'
  return `(${range}d)`
}

export interface RangeSelectorProps {
  currentRange: RangeValue
  onSelect: (range: RangeValue) => void
}

const RANGES: readonly RangeValue[] = [1, 7, 14, 30, 90, 'all']

export function RangeSelector({ currentRange, onSelect }: RangeSelectorProps) {
  return (
    <div
      data-testid="analytics-range-selector"
      role="group"
      aria-label="Select date range"
      style={{ display: 'flex', gap: '4px' }}
    >
      {RANGES.map((r) => {
        const active = currentRange === r
        const testId = r === 'all' ? 'analytics-range-all' : `analytics-range-${r}d`
        const label = r === 'all' ? 'All' : `${r}d`
        return (
          <button
            key={String(r)}
            data-testid={testId}
            onClick={() => onSelect(r)}
            style={{
              padding: '4px 10px',
              fontSize: '11.5px',
              fontWeight: active ? 600 : 400,
              background: active ? 'var(--accent-soft)' : 'var(--bg-3)',
              color: active ? 'var(--accent)' : 'var(--ink-2)',
              border: `1px solid ${active ? 'var(--accent-line)' : 'var(--border-strong)'}`,
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}
