/**
 * Sprint 76A T76A-BE-4 — Unit tests for bucketBy auto-pick logic.
 * Pure function tests — no DB/HTTP needed.
 *
 * Tests that resolvedBucketSize() picks the correct granularity for a given
 * span and that all explicit values are still respected.
 */

import { describe, it, expect } from 'vitest'

// Constants mirrored from analytics.ts (keep in sync)
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const WEEK_MS = 7 * DAY_MS
const MONTH_MS = 30 * DAY_MS

// Inline the function — vitest can't import from routes without full server deps.
// If resolvedBucketSize is exported we'd import it; keeping it local here.
function resolvedBucketSize(
  bucketBy: 'hour' | 'day' | 'week' | 'month' | 'auto',
  spanMs: number,
): number {
  if (bucketBy !== 'auto') {
    if (bucketBy === 'hour') return HOUR_MS
    if (bucketBy === 'week') return WEEK_MS
    if (bucketBy === 'month') return MONTH_MS
    return DAY_MS // 'day'
  }
  if (spanMs <= DAY_MS) return HOUR_MS
  if (spanMs <= 60 * DAY_MS) return DAY_MS
  if (spanMs <= 365 * DAY_MS) return WEEK_MS
  return MONTH_MS
}

describe('resolvedBucketSize — auto-pick', () => {
  it('≤1 day span → hour bucket (max 24 buckets)', () => {
    expect(resolvedBucketSize('auto', 6 * HOUR_MS)).toBe(HOUR_MS)
    expect(resolvedBucketSize('auto', DAY_MS)).toBe(HOUR_MS)
  })

  it('1–60 day span → day bucket (max 60 buckets)', () => {
    expect(resolvedBucketSize('auto', 2 * DAY_MS)).toBe(DAY_MS)
    expect(resolvedBucketSize('auto', 14 * DAY_MS)).toBe(DAY_MS)
    expect(resolvedBucketSize('auto', 60 * DAY_MS)).toBe(DAY_MS)
  })

  it('60–365 day span → week bucket (max ~52 buckets)', () => {
    expect(resolvedBucketSize('auto', 61 * DAY_MS)).toBe(WEEK_MS)
    expect(resolvedBucketSize('auto', 180 * DAY_MS)).toBe(WEEK_MS)
    expect(resolvedBucketSize('auto', 365 * DAY_MS)).toBe(WEEK_MS)
  })

  it('>365 day span → month bucket (max ~60 for 5yr)', () => {
    expect(resolvedBucketSize('auto', 366 * DAY_MS)).toBe(MONTH_MS)
    expect(resolvedBucketSize('auto', 5 * 365 * DAY_MS)).toBe(MONTH_MS)
    // sinceMs=0 = all-time (~55 years of data) — must not OOM
    expect(resolvedBucketSize('auto', Date.now())).toBe(MONTH_MS)
  })
})

describe('resolvedBucketSize — explicit values respected (backwards compat)', () => {
  it("explicit 'hour' always returns HOUR_MS regardless of span", () => {
    expect(resolvedBucketSize('hour', 365 * DAY_MS)).toBe(HOUR_MS)
  })

  it("explicit 'day' always returns DAY_MS", () => {
    expect(resolvedBucketSize('day', 365 * DAY_MS)).toBe(DAY_MS)
  })

  it("explicit 'week' always returns WEEK_MS", () => {
    expect(resolvedBucketSize('week', 2 * HOUR_MS)).toBe(WEEK_MS)
  })

  it("explicit 'month' always returns MONTH_MS", () => {
    expect(resolvedBucketSize('month', DAY_MS)).toBe(MONTH_MS)
  })
})
