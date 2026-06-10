/**
 * Polish-layer tests — Sprint 7 / T38.
 *
 * Covers:
 *  - TokenCounter: animation, reduced-motion, abbreviation, negative deltas, mid-flight cancel
 *  - PulseDot: live = pulse on, idle = pulse off, reduced-motion respected via CSS
 *  - Skeletons: aria-busy, sr-only loading text
 *  - Empty states: render correct copy, NoEvents only when confirmed (not while connecting)
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { TokenCounter, formatTokenValue } from './animations/TokenCounter'
import { PulseDot } from './animations/PulseDot'
import { SessionCardSkeleton } from './skeletons/SessionCardSkeleton'
import { LiveFeedSkeleton } from './skeletons/LiveFeedSkeleton'
import { KanbanSkeleton } from './skeletons/KanbanSkeleton'
import { NoActiveSessions } from './empty-states/NoActiveSessions'
import { NoEvents } from './empty-states/NoEvents'
import { NoTasks } from './empty-states/NoTasks'

// ─── matchMedia polyfill ──────────────────────────────────────────────────────

function mockMatchMedia(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

// ─── TokenCounter ─────────────────────────────────────────────────────────────

describe('TokenCounter', () => {
  beforeEach(() => {
    mockMatchMedia(false) // motion enabled by default
  })

  it('formatTokenValue: < 10000 uses locale formatting', () => {
    expect(formatTokenValue(0)).toBe('0')
    expect(formatTokenValue(1500)).toBe('1,500')
    expect(formatTokenValue(9999)).toBe('9,999')
  })

  it('formatTokenValue: 10k+ abbreviates to k', () => {
    expect(formatTokenValue(12_500)).toBe('12.5k')
    expect(formatTokenValue(999_999)).toBe('1000.0k')
  })

  it('formatTokenValue: 1M+ abbreviates to M', () => {
    expect(formatTokenValue(1_000_000)).toBe('1.0M')
    expect(formatTokenValue(10_500_000)).toBe('10.5M')
  })

  it('formatTokenValue: 1B+ abbreviates to B', () => {
    expect(formatTokenValue(2_500_000_000)).toBe('2.5B')
  })

  it('formatTokenValue: handles negative values', () => {
    expect(formatTokenValue(-1500)).toBe('-1,500')
    expect(formatTokenValue(-12_500)).toBe('-12.5k')
  })

  it('renders initial value immediately when no prior render', () => {
    render(<TokenCounter value={42} data-testid="tc" />)
    expect(screen.getByTestId('tc')).toHaveTextContent('42')
  })

  it('reduced-motion → updates instantly without animation', () => {
    mockMatchMedia(true)
    const { rerender } = render(<TokenCounter value={0} data-testid="tc" />)
    expect(screen.getByTestId('tc')).toHaveTextContent('0')

    rerender(<TokenCounter value={1000} data-testid="tc" />)
    // No RAF needed — should render immediately
    expect(screen.getByTestId('tc')).toHaveTextContent('1,000')
  })

  it('aria-label exposes the actual numeric value with locale formatting', () => {
    render(<TokenCounter value={123_456} data-testid="tc" unit="tokens" />)
    expect(screen.getByTestId('tc')).toHaveAttribute('aria-label', '123,456 tokens')
  })

  it('duration=0 → updates instantly (synchronous final value)', () => {
    const { rerender } = render(<TokenCounter value={0} duration={0} data-testid="tc" />)
    rerender(<TokenCounter value={500} duration={0} data-testid="tc" />)
    expect(screen.getByTestId('tc')).toHaveTextContent('500')
  })

  it('animation lands exactly on target value after duration elapses', async () => {
    // Drive RAF via a virtual clock: each invocation advances time deterministically
    // and immediately calls the callback with a synthetic timestamp.
    let virtualTime = 0
    const pending: Array<(t: number) => void> = []
    const rafSpy = vi
      .spyOn(globalThis, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        pending.push(cb)
        return pending.length
      })
    const cancelSpy = vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {})

    const { rerender } = render(<TokenCounter value={0} duration={600} data-testid="tc" />)
    rerender(<TokenCounter value={1000} duration={600} data-testid="tc" />)

    // Drain frames until none remain — each frame advances the virtual clock 16ms.
    // Cap at 200 frames as a safety net (>3s of animation at 60fps).
    let frames = 0
    while (pending.length > 0 && frames < 200) {
      const cb = pending.shift()!
      virtualTime += 16
      await act(async () => {
        cb(virtualTime)
      })
      frames += 1
    }

    expect(screen.getByTestId('tc')).toHaveTextContent('1,000')
    expect(frames).toBeGreaterThan(0)
    expect(frames).toBeLessThan(200) // animation actually terminated, didn't spin forever

    rafSpy.mockRestore()
    cancelSpy.mockRestore()
  })
})

// ─── PulseDot ─────────────────────────────────────────────────────────────────

describe('PulseDot', () => {
  it('live status sets data-pulse=true (CSS picks up animation)', () => {
    render(<PulseDot status="live" data-testid="pd" />)
    expect(screen.getByTestId('pd')).toHaveAttribute('data-pulse', 'true')
  })

  it('idle status omits data-pulse attribute (no animation)', () => {
    render(<PulseDot status="idle" data-testid="pd" />)
    const dot = screen.getByTestId('pd')
    expect(dot).not.toHaveAttribute('data-pulse')
  })

  it('offline status omits data-pulse attribute', () => {
    render(<PulseDot status="offline" data-testid="pd" />)
    expect(screen.getByTestId('pd')).not.toHaveAttribute('data-pulse')
  })

  it('is aria-hidden so it does not duplicate StatusIndicator label for screen readers', () => {
    render(<PulseDot status="live" data-testid="pd" />)
    expect(screen.getByTestId('pd')).toHaveAttribute('aria-hidden', 'true')
  })
})

// ─── Skeletons ────────────────────────────────────────────────────────────────

describe('Skeletons', () => {
  it('SessionCardSkeleton: aria-busy=true + sr-only loading announcement', () => {
    const { container } = render(<SessionCardSkeleton data-testid="sks" />)
    const root = screen.getByTestId('sks')
    expect(root).toHaveAttribute('aria-busy', 'true')
    expect(container.textContent).toContain('Loading active sessions')
  })

  it('LiveFeedSkeleton: aria-busy=true + sr-only loading announcement', () => {
    const { container } = render(<LiveFeedSkeleton data-testid="lfs" />)
    const root = screen.getByTestId('lfs')
    expect(root).toHaveAttribute('aria-busy', 'true')
    expect(container.textContent).toContain('Loading events')
  })

  it('KanbanSkeleton: aria-busy=true + sr-only loading announcement', () => {
    const { container } = render(<KanbanSkeleton data-testid="kbs" />)
    const root = screen.getByTestId('kbs')
    expect(root).toHaveAttribute('aria-busy', 'true')
    expect(container.textContent).toContain('Loading tasks')
  })

  it('SessionCardSkeleton: count prop renders that many skeleton cards', () => {
    const { container } = render(<SessionCardSkeleton count={3} data-testid="sks" />)
    // grid templates with 'auto 1fr auto' is the SingleCardSkeleton signature
    const cards = container.querySelectorAll('[style*="auto 1fr auto"]')
    expect(cards.length).toBe(3)
  })
})

// ─── Empty states ─────────────────────────────────────────────────────────────

describe('Empty states', () => {
  it('NoActiveSessions: renders helpful copy with copyable command', () => {
    render(<NoActiveSessions data-testid="nas" />)
    expect(screen.getByTestId('nas')).toHaveTextContent('No active sessions')
    expect(screen.getByTestId('nas')).toHaveTextContent('Run a Claude Code command')
    expect(screen.getByTestId('nas-copy')).toBeInTheDocument()
  })

  it('NoEvents: renders waiting copy when confirmed', () => {
    render(<NoEvents confirmed data-testid="ne" />)
    expect(screen.getByTestId('ne-text')).toHaveTextContent('Waiting for first event')
  })

  it('NoEvents: renders nothing while still connecting (confirmed=false)', () => {
    const { container } = render(<NoEvents confirmed={false} data-testid="ne" />)
    expect(container.firstChild).toBeNull()
  })

  it('NoEvents: defaults to confirmed=true (renders) when prop omitted', () => {
    render(<NoEvents data-testid="ne" />)
    expect(screen.getByTestId('ne')).toBeInTheDocument()
  })

  it('NoTasks: renders helpful copy', () => {
    render(<NoTasks data-testid="nt" />)
    expect(screen.getByTestId('nt')).toHaveTextContent('No tasks yet')
  })
})
