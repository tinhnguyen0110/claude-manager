/**
 * Sprint 78 tests — PlanPicker badge consistency.
 * T78-FE-1: "Plan Mode" badge on each PlanPicker session row
 * T78-FE-2: shared SourceBadge component renders correctly
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { CommandRegistryProvider } from '../context/CommandRegistryContext'
import { setAuthToken, clearAuthToken } from '../api/client'
import { SourceBadge } from './plans/SourceBadge'
import { PlanPicker } from './Plans'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
}

function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <MemoryRouter initialEntries={['/plans']}>
      <QueryClientProvider client={makeQC()}>
        <CommandRegistryProvider>
          <Routes>
            <Route path="/plans" element={<>{children}</>} />
            <Route path="/plans/:id" element={<div data-testid="plan-viewer-page" />} />
          </Routes>
        </CommandRegistryProvider>
      </QueryClientProvider>
    </MemoryRouter>
  )
}

// ─── T78-FE-2: SourceBadge shared component ──────────────────────────────────

describe('SourceBadge — T78-FE-2: shared component', () => {
  it('renders "Plan Mode" badge for ExitPlanMode', () => {
    render(<SourceBadge source="ExitPlanMode" />, {
      wrapper: ({ children }) => <MemoryRouter>{children}</MemoryRouter>,
    })
    expect(screen.getByTestId('plan-source-badge')).toHaveTextContent('Plan Mode')
  })

  it('has aria-label "Plan Mode"', () => {
    render(<SourceBadge source="ExitPlanMode" />, {
      wrapper: ({ children }) => <MemoryRouter>{children}</MemoryRouter>,
    })
    expect(screen.getByLabelText('Plan Mode')).toBeInTheDocument()
  })

  it('renders nothing for null source', () => {
    render(<SourceBadge source={null} />, {
      wrapper: ({ children }) => <MemoryRouter>{children}</MemoryRouter>,
    })
    expect(screen.queryByTestId('plan-source-badge')).not.toBeInTheDocument()
  })

  it('renders nothing for undefined source', () => {
    render(<SourceBadge source={undefined} />, {
      wrapper: ({ children }) => <MemoryRouter>{children}</MemoryRouter>,
    })
    expect(screen.queryByTestId('plan-source-badge')).not.toBeInTheDocument()
  })
})

// ─── T78-FE-1: Badge on PlanPicker rows ──────────────────────────────────────

describe('PlanPicker — T78-FE-1: Plan Mode badge on session rows', () => {
  beforeEach(() => {
    setAuthToken('test')
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const path = new URL(url).pathname
        const defaults: Record<string, unknown> = {
          '/api/sessions/with-plans': {
            success: true,
            data: {
              items: [
                {
                  id: 's-badge-test-01',
                  projectPath: '/home/user/myproject',
                  status: 'active',
                  startedAt: Date.now() - 3600000,
                  endedAt: null,
                  planCount: 2,
                },
                {
                  id: 's-badge-test-02',
                  projectPath: '/home/user/otherproject',
                  status: 'active',
                  startedAt: Date.now() - 7200000,
                  endedAt: null,
                  planCount: 1,
                },
              ],
            },
          },
        }
        const body = defaults[path] ?? { success: true, data: { items: [] } }
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: () => Promise.resolve(body),
        })
      }),
    )
  })

  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('each session row shows plan-source-badge', async () => {
    render(<PlanPicker />, { wrapper: Wrapper })
    await waitFor(() => screen.getByTestId('session-row-s-badge-test-01'), { timeout: 3000 })
    // Both rows should have badges
    const badges = screen.getAllByTestId('plan-source-badge')
    expect(badges.length).toBeGreaterThanOrEqual(2)
  })

  it('badge on row has text "Plan Mode"', async () => {
    render(<PlanPicker />, { wrapper: Wrapper })
    await waitFor(() => screen.getByTestId('session-row-s-badge-test-01'), { timeout: 3000 })
    const badges = screen.getAllByTestId('plan-source-badge')
    expect(badges[0]).toHaveTextContent('Plan Mode')
  })

  it('planCount still shows alongside badge', async () => {
    render(<PlanPicker />, { wrapper: Wrapper })
    await waitFor(() => screen.getByTestId('session-row-s-badge-test-01'), { timeout: 3000 })
    expect(screen.getByTestId('plan-count-s-badge-test-01')).toHaveTextContent('2 plans')
  })

  it('empty PlanPicker (0 sessions) shows no badges', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: () => Promise.resolve({ success: true, data: { items: [] } }),
        }),
      ),
    )
    render(<PlanPicker />, { wrapper: Wrapper })
    await waitFor(() => screen.getByTestId('plans-empty-global'), { timeout: 3000 })
    expect(screen.queryByTestId('plan-source-badge')).not.toBeInTheDocument()
  })
})
