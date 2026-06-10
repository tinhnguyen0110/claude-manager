/**
 * Sprint 77 tests — Plans tab: source badge + planFilePath.
 * CEO scope update: only 'ExitPlanMode' source (legacy plans deleted on migration).
 * T77-FE-1: copy update (no mcp__ui__present)
 * T77-FE-2: "Plan Mode" badge for ExitPlanMode; no badge for null/undefined
 * T77-FE-3: planFilePath display (non-clickable, basename only, truncated)
 * T77-FE-6: 4 tests (dropped legacy/filter tests per scope change)
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { PlanCard } from './plans/PlanCard'
import type { Plan } from '../api/client'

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

// Use Record to avoid type intersection conflicts with PlanWithMeta's narrow source type
function makePlan(
  partial?: Record<string, unknown>,
): Plan & { source?: 'ExitPlanMode' | null; planFilePath?: string | null } {
  return {
    id: 'plan-test-001',
    sessionId: 'session-001',
    content: '# Test Plan\n\nStep 1.',
    version: 1,
    createdAt: Date.now(),
    ...partial,
  } as Plan & { source?: 'ExitPlanMode' | null; planFilePath?: string | null }
}

// ─── T77-FE-2: Source badge ───────────────────────────────────────────────────

describe('PlanCard — T77-FE-2: source badge', () => {
  it('shows "Plan Mode" badge for ExitPlanMode source', () => {
    render(<PlanCard plan={makePlan({ source: 'ExitPlanMode' })} sessionId="s1" />, {
      wrapper: Wrapper,
    })
    expect(screen.getByTestId('plan-source-badge')).toHaveTextContent('Plan Mode')
  })

  it('does NOT show badge when source is null (post-migration transitional)', () => {
    render(<PlanCard plan={makePlan({ source: null })} sessionId="s1" />, { wrapper: Wrapper })
    expect(screen.queryByTestId('plan-source-badge')).not.toBeInTheDocument()
  })

  it('does NOT show badge when source is undefined', () => {
    render(<PlanCard plan={makePlan()} sessionId="s1" />, { wrapper: Wrapper })
    expect(screen.queryByTestId('plan-source-badge')).not.toBeInTheDocument()
  })
})

// ─── T77-FE-3: planFilePath ───────────────────────────────────────────────────

describe('PlanCard — T77-FE-3: planFilePath display', () => {
  it('shows plan-file-path testid when planFilePath set', () => {
    render(
      <PlanCard
        plan={makePlan({ planFilePath: '/home/user/.claude/plans/my-plan.md' })}
        sessionId="s1"
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('plan-file-path')).toBeInTheDocument()
  })

  it('shows basename only (not full path)', () => {
    render(
      <PlanCard
        plan={makePlan({ planFilePath: '/home/user/.claude/plans/my-plan.md' })}
        sessionId="s1"
      />,
      { wrapper: Wrapper },
    )
    const el = screen.getByTestId('plan-file-path')
    expect(el.textContent).toContain('my-plan.md')
    expect(el.textContent).not.toContain('/home/user')
  })

  it('does NOT show plan-file-path when planFilePath is null', () => {
    render(<PlanCard plan={makePlan({ planFilePath: null })} sessionId="s1" />, {
      wrapper: Wrapper,
    })
    expect(screen.queryByTestId('plan-file-path')).not.toBeInTheDocument()
  })

  it('does NOT show plan-file-path when planFilePath is undefined', () => {
    render(<PlanCard plan={makePlan()} sessionId="s1" />, { wrapper: Wrapper })
    expect(screen.queryByTestId('plan-file-path')).not.toBeInTheDocument()
  })

  it('shows 📄 emoji prefix', () => {
    render(<PlanCard plan={makePlan({ planFilePath: '/home/user/plan.md' })} sessionId="s1" />, {
      wrapper: Wrapper,
    })
    expect(screen.getByTestId('plan-file-path').textContent).toContain('📄')
  })

  it('truncates very long filenames at 80 chars', () => {
    const longName = 'a'.repeat(100) + '.md'
    render(
      <PlanCard plan={makePlan({ planFilePath: `/home/user/${longName}` })} sessionId="s1" />,
      { wrapper: Wrapper },
    )
    const displayedName =
      screen.getByTestId('plan-file-path').textContent?.replace('📄', '').trim() ?? ''
    expect(displayedName.length).toBeLessThanOrEqual(80)
  })

  it('handles Windows-style paths (backslash)', () => {
    render(
      <PlanCard
        plan={makePlan({ planFilePath: 'C:\\Users\\user\\plans\\my-plan.md' })}
        sessionId="s1"
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('plan-file-path').textContent).toContain('my-plan.md')
  })
})
