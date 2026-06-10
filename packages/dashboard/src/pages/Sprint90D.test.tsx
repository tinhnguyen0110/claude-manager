/**
 * Sprint 90D tests — "Active (Nm ago)" precise activity labels.
 * T90D-FE-1..4: formatSessionActivity helper covers all 4 status paths.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { formatSessionActivity } from '../lib/format'

const NOW = Date.now()

// ─── formatSessionActivity — all paths ────────────────────────────────────────

describe('formatSessionActivity — T90D: active + recent (< 5min)', () => {
  it('returns "Active now" when lastEventAt < 5 min ago', () => {
    const lea = NOW - 2 * 60_000 // 2 min ago
    expect(formatSessionActivity('active', lea, null)).toBe('Active now')
  })

  it('returns "Active now" when lastEventAt is 0ms ago (exact now)', () => {
    expect(formatSessionActivity('active', NOW, null)).toBe('Active now')
  })

  it('returns "Active now" for clock skew (future timestamp)', () => {
    const lea = NOW + 5000 // slightly in future
    expect(formatSessionActivity('active', lea, null)).toBe('Active now')
  })
})

describe('formatSessionActivity — T90D: active + stale (≥ 5min)', () => {
  it('returns "Active (11m ago)" for 11 minutes', () => {
    const lea = NOW - 11 * 60_000
    expect(formatSessionActivity('active', lea, null)).toBe('Active (11m ago)')
  })

  it('returns "Active (2h ago)" for 2 hours', () => {
    const lea = NOW - 2 * 3600_000
    expect(formatSessionActivity('active', lea, null)).toBe('Active (2h ago)')
  })

  it('caps at 30d ago for extreme stale values', () => {
    const lea = NOW - 100 * 24 * 3600_000 // 100 days
    expect(formatSessionActivity('active', lea, null)).toBe('Active (30d ago)')
  })
})

describe('formatSessionActivity — T90D: active + null lastEventAt', () => {
  it('returns "Active" when lastEventAt is null', () => {
    expect(formatSessionActivity('active', null, null)).toBe('Active')
  })

  it('returns "Active" when lastEventAt is undefined', () => {
    expect(formatSessionActivity('active', undefined, null)).toBe('Active')
  })
})

describe('formatSessionActivity — T90D: ended path', () => {
  it('returns "Ended 5m ago" using lastEventAt', () => {
    const lea = NOW - 5 * 60_000
    expect(formatSessionActivity('ended', lea, NOW - 10 * 60_000)).toBe('Ended 5m ago')
  })

  it('falls back to endedAt when lastEventAt is null', () => {
    const endedAt = NOW - 30 * 60_000 // 30 min ago
    expect(formatSessionActivity('ended', null, endedAt)).toBe('Ended 30m ago')
  })

  it('returns "Ended 2h ago" for 2 hour ended session', () => {
    const lea = NOW - 2 * 3600_000
    expect(formatSessionActivity('ended', lea, null)).toBe('Ended 2h ago')
  })

  it('returns "Ended 3d ago" for 3 day ended session', () => {
    const lea = NOW - 3 * 24 * 3600_000
    expect(formatSessionActivity('ended', lea, null)).toBe('Ended 3d ago')
  })

  it('returns "Ended just now" for < 1min', () => {
    const lea = NOW - 30_000 // 30s
    expect(formatSessionActivity('ended', lea, null)).toBe('Ended just now')
  })
})

describe('formatSessionActivity — T90D: empty / no-activity path', () => {
  it('returns "(no activity)" for empty status', () => {
    expect(formatSessionActivity('empty', null, null)).toBe('(no activity)')
  })

  it('returns "(no activity)" for zero-token ended session', () => {
    expect(formatSessionActivity('ended', null, null, 0, 0)).toBe('(no activity)')
  })
})
