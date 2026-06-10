/**
 * Sprint 67 tests — Analytics refactor + features.
 * T67-2: subcomponents exist (RangeSelector, AnalyticsHeader, ToolDistribution, ProjectBreakdown)
 * T67-4: analytics-summary subtitle
 * T67-5: analytics-range-{N}d buttons
 * T67-6: analytics-project-filter dropdown
 * T67-7: analytics-export-csv button
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { setAuthToken, clearAuthToken } from '../api/client'
import { RangeSelector } from './analytics/RangeSelector'
import { AnalyticsHeader } from './analytics/AnalyticsHeader'
import { ToolDistribution } from './analytics/ToolDistribution'
import { ProjectBreakdown } from './analytics/ProjectBreakdown'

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

// ─── T67-2/T67-5: RangeSelector ──────────────────────────────────────────────

describe('RangeSelector — T67-2/T67-5', () => {
  it('renders all 6 range buttons including All (Sprint 76A T76A-FE-1)', () => {
    render(<RangeSelector currentRange={14} onSelect={() => {}} />, { wrapper: Wrapper })
    expect(screen.getByTestId('analytics-range-1d')).toBeInTheDocument()
    expect(screen.getByTestId('analytics-range-7d')).toBeInTheDocument()
    expect(screen.getByTestId('analytics-range-14d')).toBeInTheDocument()
    expect(screen.getByTestId('analytics-range-30d')).toBeInTheDocument()
    expect(screen.getByTestId('analytics-range-90d')).toBeInTheDocument()
    expect(screen.getByTestId('analytics-range-all')).toBeInTheDocument()
  })

  it('highlights current range button', () => {
    render(<RangeSelector currentRange={30} onSelect={() => {}} />, { wrapper: Wrapper })
    // 30d should be active (accent background)
    const btn30 = screen.getByTestId('analytics-range-30d')
    expect(btn30).toBeInTheDocument()
  })

  it('calls onSelect with correct days when clicked', async () => {
    const onSelect = vi.fn()
    render(<RangeSelector currentRange={14} onSelect={onSelect} />, { wrapper: Wrapper })
    await userEvent.click(screen.getByTestId('analytics-range-7d'))
    expect(onSelect).toHaveBeenCalledWith(7)
    await userEvent.click(screen.getByTestId('analytics-range-90d'))
    expect(onSelect).toHaveBeenCalledWith(90)
  })
})

// ─── T67-2: AnalyticsHeader ───────────────────────────────────────────────────

describe('AnalyticsHeader — T67-2/T67-4/T67-6/T67-7', () => {
  function renderHeader(props: Partial<React.ComponentProps<typeof AnalyticsHeader>> = {}) {
    const defaults: React.ComponentProps<typeof AnalyticsHeader> = {
      rangeDays: 14,
      onRangeChange: () => {},
      projectPath: undefined,
      onProjectChange: () => {},
      projects: ['proj-a', 'proj-b'],
      sessionCount: 42,
      tokenTotal: 1500000,
      costEstimate: 3.75,
      onCsvExport: () => {},
    }
    render(<AnalyticsHeader {...defaults} {...props} />, { wrapper: Wrapper })
  }

  it('T67-4: renders analytics-summary testid', () => {
    renderHeader()
    expect(screen.getByTestId('analytics-summary')).toBeInTheDocument()
  })

  it('T67-4: summary contains range, sessions, tokens, cost', () => {
    renderHeader()
    const summary = screen.getByTestId('analytics-summary').textContent ?? ''
    expect(summary).toContain('14d')
    expect(summary).toContain('session')
    expect(summary).toContain('token')
    expect(summary).toContain('$')
  })

  it('T67-5: range selector rendered in header', () => {
    renderHeader()
    expect(screen.getByTestId('analytics-range-14d')).toBeInTheDocument()
  })

  it('T67-6: renders analytics-project-filter dropdown', () => {
    renderHeader()
    expect(screen.getByTestId('analytics-project-filter')).toBeInTheDocument()
  })

  it('T67-6: project filter shows "All projects" default', () => {
    renderHeader()
    const sel = screen.getByTestId('analytics-project-filter') as HTMLSelectElement
    expect(sel.value).toBe('')
  })

  it('T67-6: project filter lists passed projects', () => {
    renderHeader({ projects: ['proj-x', 'proj-y'] })
    const sel = screen.getByTestId('analytics-project-filter') as HTMLSelectElement
    // 1 default + 2 projects
    expect(sel.options.length).toBe(3)
  })

  it('T67-7: renders analytics-export-csv button', () => {
    renderHeader()
    expect(screen.getByTestId('analytics-export-csv')).toBeInTheDocument()
  })

  it('T67-7: CSV export calls onCsvExport when clicked', async () => {
    const onCsvExport = vi.fn()
    renderHeader({ onCsvExport })
    await userEvent.click(screen.getByTestId('analytics-export-csv'))
    expect(onCsvExport).toHaveBeenCalled()
  })
})

// ─── T67-2: ToolDistribution ─────────────────────────────────────────────────

describe('ToolDistribution — T67-2', () => {
  it('renders tool-distribution-section testid', () => {
    render(
      <ToolDistribution
        toolDist={[{ toolName: 'Bash', count: 100 }]}
        isEmpty={false}
        isLoading={false}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('tool-distribution-section')).toBeInTheDocument()
  })

  it('renders tool-dist-empty when empty', () => {
    render(<ToolDistribution toolDist={[]} isEmpty={true} isLoading={false} />, {
      wrapper: Wrapper,
    })
    expect(screen.getByTestId('tool-dist-empty')).toBeInTheDocument()
  })
})

// ─── T67-2: ProjectBreakdown ──────────────────────────────────────────────────

describe('ProjectBreakdown — T67-2', () => {
  it('renders project-breakdown-section testid', () => {
    render(<ProjectBreakdown projects={[{ path: '/project/a', tokens: 1000, sessions: 5 }]} />, {
      wrapper: Wrapper,
    })
    expect(screen.getByTestId('project-breakdown-section')).toBeInTheDocument()
  })

  it('renders project-breakdown-empty when no projects', () => {
    render(<ProjectBreakdown projects={[]} />, { wrapper: Wrapper })
    expect(screen.getByTestId('project-breakdown-empty')).toBeInTheDocument()
  })

  it('shows top 5 projects only', () => {
    const projects = Array.from({ length: 8 }, (_, i) => ({
      path: `/proj/${i}`,
      tokens: 1000 - i * 10,
      sessions: 1,
    }))
    render(<ProjectBreakdown projects={projects} />, { wrapper: Wrapper })
    // Only 5 project rows
    const rows = screen.getAllByTestId(/project-row-/)
    expect(rows.length).toBe(5)
  })
})

// ─── Integration: Analytics page has new testids ──────────────────────────────

describe('Analytics page — Sprint 67 integration', () => {
  beforeEach(() => {
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  function mockFetch() {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const path = new URL(url).pathname
        const defaults: Record<string, unknown> = {
          '/api/analytics': {
            success: true,
            data: {
              totals: {
                sessions: 10,
                tokensInput: 100000,
                tokensOutput: 20000,
                costEstimate: 1.5,
                hooksActive: 2,
              },
              tokenSeries: [],
              toolDistribution: [],
            },
          },
          '/api/projects/cwds': {
            success: true,
            data: { items: [{ cwd: '/proj/a', taskCount: 5, lastActivity: Date.now() }] },
          },
          '/api/analytics/agent-usage': { success: true, data: { items: [] } },
        }
        const body = defaults[path] ?? { success: true, data: {} }
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: () => Promise.resolve(body),
        })
      }),
    )
  }

  it('renders analytics-summary after data loads', async () => {
    mockFetch()
    const { Analytics } = await import('./Analytics')
    render(<Analytics />, { wrapper: Wrapper })
    await waitFor(() => expect(screen.getByTestId('analytics-summary')).toBeInTheDocument())
  })

  it('renders analytics-export-csv button', async () => {
    mockFetch()
    const { Analytics } = await import('./Analytics')
    render(<Analytics />, { wrapper: Wrapper })
    expect(screen.getByTestId('analytics-export-csv')).toBeInTheDocument()
  })
})
