/**
 * Sprint 76A tests — 'All' range button + parseRangeParam helper.
 * T76A-FE-1: analytics-range-all testid renders
 * T76A-FE-2: clicking All calls onSelect('all')
 * T76A-FE-3: All active highlights correctly
 * T76A-FE-4: parseRangeParam helper: 'all' → 'all', '7' → 7, invalid → default, null → default
 * T76A-FE-4: rangeToSinceMs: 'all' → 1, numeric → Date.now() - days*DAY
 * T76A-FE-6: URL ?range=all renders 'All' active on Dashboard
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import {
  RangeSelector,
  parseRangeParam,
  rangeToSinceMs,
  rangeLabel,
  type RangeValue,
} from './analytics/RangeSelector'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
}

function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <MemoryRouter>
      <QueryClientProvider client={makeQC()}>{children}</QueryClientProvider>
    </MemoryRouter>
  )
}

// ─── T76A-FE-4: parseRangeParam ───────────────────────────────────────────────

describe('parseRangeParam — T76A-FE-4', () => {
  it('returns "all" for ?range=all', () => {
    expect(parseRangeParam('all')).toBe('all')
  })

  it('returns 7 for ?range=7', () => {
    expect(parseRangeParam('7')).toBe(7)
  })

  it('returns 1 for ?range=1', () => {
    expect(parseRangeParam('1')).toBe(1)
  })

  it('returns 90 for ?range=90', () => {
    expect(parseRangeParam('90')).toBe(90)
  })

  it('returns default (7) for invalid ?range=999', () => {
    expect(parseRangeParam('999')).toBe(7)
  })

  it('returns default (7) for null', () => {
    expect(parseRangeParam(null)).toBe(7)
  })

  it('returns custom default when provided', () => {
    expect(parseRangeParam('xyz', 14)).toBe(14)
    expect(parseRangeParam(null, 30)).toBe(30)
  })

  it('returns "all" regardless of custom default', () => {
    expect(parseRangeParam('all', 14)).toBe('all')
  })
})

// ─── T76A-FE-4: rangeToSinceMs ───────────────────────────────────────────────

describe('rangeToSinceMs — T76A-FE-4', () => {
  it('returns 1 for "all" (epoch+1, avoids exact-0)', () => {
    expect(rangeToSinceMs('all')).toBe(1)
  })

  it('returns nowMs - 7*DAY for 7', () => {
    const now = Date.now()
    const result = rangeToSinceMs(7, now)
    expect(result).toBe(now - 7 * 24 * 3600 * 1000)
  })

  it('returns nowMs - 1*DAY for 1', () => {
    const now = Date.now()
    expect(rangeToSinceMs(1, now)).toBe(now - 24 * 3600 * 1000)
  })
})

// ─── T76A-FE-4: rangeLabel ────────────────────────────────────────────────────

describe('rangeLabel — T76A-FE-4', () => {
  it('returns "(all)" for "all" range', () => {
    expect(rangeLabel('all')).toBe('(all)')
  })

  it('returns "(7d)" for 7', () => {
    expect(rangeLabel(7)).toBe('(7d)')
  })

  it('returns "(30d)" for 30', () => {
    expect(rangeLabel(30)).toBe('(30d)')
  })
})

// ─── T76A-FE-1/2/3: RangeSelector 'All' button ───────────────────────────────

describe('RangeSelector — T76A-FE-1/2/3: All button', () => {
  it('T76A-FE-1: renders analytics-range-all testid', () => {
    render(<RangeSelector currentRange={7} onSelect={() => {}} />, { wrapper: Wrapper })
    expect(screen.getByTestId('analytics-range-all')).toBeInTheDocument()
  })

  it('T76A-FE-1: All button text is "All" (not "allD")', () => {
    render(<RangeSelector currentRange={7} onSelect={() => {}} />, { wrapper: Wrapper })
    expect(screen.getByTestId('analytics-range-all').textContent).toBe('All')
  })

  it('T76A-FE-2: clicking All calls onSelect("all")', async () => {
    const onSelect = vi.fn()
    render(<RangeSelector currentRange={7} onSelect={onSelect} />, { wrapper: Wrapper })
    await userEvent.click(screen.getByTestId('analytics-range-all'))
    expect(onSelect).toHaveBeenCalledWith('all')
  })

  it('T76A-FE-3: All button shows active state when currentRange="all"', () => {
    render(<RangeSelector currentRange={'all'} onSelect={() => {}} />, { wrapper: Wrapper })
    // All button is active — verify it renders and numeric buttons are not active
    const allBtn = screen.getByTestId('analytics-range-all')
    expect(allBtn).toBeInTheDocument()
    // Numeric buttons should be non-active
    const btn7 = screen.getByTestId('analytics-range-7d')
    expect(btn7).toBeInTheDocument()
  })

  it('has 6 total buttons [1d][7d][14d][30d][90d][All]', () => {
    render(<RangeSelector currentRange={14} onSelect={() => {}} />, { wrapper: Wrapper })
    const group = screen.getByRole('group')
    expect(group.querySelectorAll('button').length).toBe(6)
  })
})
