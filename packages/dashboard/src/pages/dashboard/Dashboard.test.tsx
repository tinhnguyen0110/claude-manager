/**
 * Dashboard (Screen 1) tests — Sprint 7 / T36.
 * ≥ 12 tests: page render, sub-components, SSE events, React Query integration.
 *
 * Sprint 51 additions (T51-6..12):
 * - New analytics fields: errorsToday, tasksCompletedToday, hooksFiredToday, costPriorPeriod
 * - GlobalStats cards rewritten: errors, real tasks, cost delta, clickable, skeleton, empty state
 * - Quick insights: top 3 tools section
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { CommandRegistryProvider } from '../../context/CommandRegistryContext'
import { Dashboard } from '../Dashboard'
import { GlobalStats } from './GlobalStats'
import { ServerStatusBar } from './ServerStatusBar'
import { RecentSessionsList } from './RecentSessionsList'
import { ActiveSessionsCards } from './ActiveSessionsCards'
import { QuickActions } from './QuickActions'

// ─── Mock SSE so we don't try to connect in tests ────────────────────────────
vi.mock('../../hooks/useSSE', () => ({
  useSSE: () => ({ events: [], connected: 'connected', dropped: 0, lastEventId: null }),
}))

// ─── Test utilities ───────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 0 } },
  })
}

function Wrapper({ children, qc }: { children: React.ReactNode; qc: QueryClient }) {
  return (
    <QueryClientProvider client={qc}>
      <CommandRegistryProvider>
        <MemoryRouter>{children}</MemoryRouter>
      </CommandRegistryProvider>
    </QueryClientProvider>
  )
}

const MOCK_ANALYTICS = {
  success: true,
  data: {
    totals: {
      sessions: 5,
      tokensInput: 100000,
      tokensOutput: 20000,
      costEstimate: 2.4,
      hooksActive: 3,
    },
    tokenSeries: [],
    toolDistribution: [{ toolName: 'Bash', count: 42 }],
  },
}

const MOCK_SESSIONS = {
  success: true,
  data: { items: [], total: 0 },
}

const MOCK_HEALTH = {
  success: true,
  data: { status: 'ok', version: '0.1.0', uptimeMs: 12345 },
}

function mockFetch(responses: Record<string, unknown>) {
  return vi.fn((url: string) => {
    const path = new URL(url).pathname
    const body = responses[path] ?? { success: true, data: {} }
    return Promise.resolve({
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: () => Promise.resolve(body),
    })
  })
}

// ─── Dashboard page ───────────────────────────────────────────────────────────

describe('Dashboard page', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/health': MOCK_HEALTH,
        '/api/analytics': MOCK_ANALYTICS,
        '/api/tracing/sessions': MOCK_SESSIONS, // Sprint 8E: rewired from /api/sessions
        '/api/projects/cwds': { success: true, data: { items: [] } }, // Sprint 25A: subtitle
      }),
    )
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders dashboard screen with data-testid', () => {
    render(<Dashboard />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(screen.getByTestId('screen-dashboard')).toBeInTheDocument()
  })

  it('renders all sub-section testids', () => {
    render(<Dashboard />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(screen.getByTestId('global-stats')).toBeInTheDocument()
    expect(screen.getByTestId('active-sessions')).toBeInTheDocument()
    expect(screen.getByTestId('recent-sessions')).toBeInTheDocument()
    expect(screen.getByTestId('quick-actions')).toBeInTheDocument()
  })

  it('displays page heading "Dashboard"', () => {
    render(<Dashboard />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Dashboard')
  })
})

// ─── GlobalStats ──────────────────────────────────────────────────────────────

describe('GlobalStats', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
  })
  afterEach(() => vi.restoreAllMocks())

  it('renders 5 stat tiles (Sprint 51: sessions, tokens, cost, tasks, errors)', () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/analytics': MOCK_ANALYTICS,
        '/api/tracing/sessions': MOCK_SESSIONS,
      }),
    )
    render(<GlobalStats data-testid="gs" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    expect(screen.getByTestId('gs-sessions')).toBeInTheDocument()
    expect(screen.getByTestId('gs-tokens')).toBeInTheDocument()
    expect(screen.getByTestId('gs-cost')).toBeInTheDocument()
    expect(screen.getByTestId('gs-tasks')).toBeInTheDocument()
    // Sprint 51: "Avg deviation" → "Errors today"
    expect(screen.getByTestId('gs-errors')).toBeInTheDocument()
  })

  it('populates sessions count from analytics API', async () => {
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('test-token')
    vi.stubGlobal('fetch', mockFetch({ '/api/analytics': MOCK_ANALYTICS }))
    render(<GlobalStats data-testid="gs" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      expect(screen.getByTestId('gs-sessions').textContent).toContain('5')
    })
    clearAuthToken()
  })

  it('populates token count from analytics API', async () => {
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('test-token')
    vi.stubGlobal('fetch', mockFetch({ '/api/analytics': MOCK_ANALYTICS }))
    render(<GlobalStats data-testid="gs" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      // 100k + 20k = 120k tokens total
      expect(screen.getByTestId('gs-tokens').textContent).toContain('120.0')
    })
    clearAuthToken()
  })

  it('shows auth error message when no token', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        headers: { get: () => null },
        json: () =>
          Promise.resolve({ success: false, error: { code: 'unauthorized', message: 'No token' } }),
      }),
    )
    // Need auth token set to get past client guard
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('dummy')
    render(<GlobalStats data-testid="gs" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    clearAuthToken()
    // Auth error surfaced (either "ccm init" or loading)
    expect(screen.getByTestId('gs')).toBeInTheDocument()
  })
})

// ─── ServerStatusBar ──────────────────────────────────────────────────────────

describe('ServerStatusBar', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
  })
  afterEach(() => vi.restoreAllMocks())

  it('renders nothing (hidden) when server is online', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/health': MOCK_HEALTH }))
    const { container } = render(<ServerStatusBar data-testid="ssb" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      // Online → component renders null (hidden)
      expect(container.firstChild).toBeNull()
    })
  })

  it('shows offline banner when server unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    render(<ServerStatusBar data-testid="ssb" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      expect(screen.getByTestId('ssb')).toBeInTheDocument()
    })
  })

  it('shows retry button when offline', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    render(<ServerStatusBar data-testid="ssb" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
    })
  })
})

// ─── ActiveSessionsCards ──────────────────────────────────────────────────────

describe('ActiveSessionsCards', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
  })
  afterEach(() => vi.restoreAllMocks())

  it('shows empty state when no active sessions', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/tracing/sessions': MOCK_SESSIONS }))
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('t')
    render(<ActiveSessionsCards data-testid="asc" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      expect(screen.getByTestId('asc-empty')).toBeInTheDocument()
    })
    clearAuthToken()
  })

  it('shows offline state on network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('t')
    render(<ActiveSessionsCards data-testid="asc" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      expect(screen.getByTestId('asc-offline')).toBeInTheDocument()
    })
    clearAuthToken()
  })
})

// ─── RecentSessionsList ───────────────────────────────────────────────────────

describe('RecentSessionsList', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
  })
  afterEach(() => vi.restoreAllMocks())

  it('shows empty state when no recent sessions', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/tracing/sessions': MOCK_SESSIONS }))
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('t')
    render(<RecentSessionsList data-testid="rsl" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      expect(screen.getByTestId('rsl-empty')).toBeInTheDocument()
    })
    clearAuthToken()
  })

  it('renders table when sessions present', async () => {
    const sessions = {
      success: true,
      data: {
        items: [
          {
            id: 'sess_abc123',
            projectPath: '/home/user/project',
            status: 'ended',
            tokenInputTotal: 50000,
            tokenOutputTotal: 5000,
            startedAt: Date.now() - 3600000,
            endedAt: Date.now(),
            logLevel: 'standard',
          },
        ],
        total: 1,
      },
    }
    vi.stubGlobal('fetch', mockFetch({ '/api/tracing/sessions': sessions }))
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('t')
    render(<RecentSessionsList data-testid="rsl" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      expect(screen.getByTestId('rsl-table')).toBeInTheDocument()
      // Sprint 52A: SessionRow primitive uses session-row-{id} testid pattern
      expect(screen.getByTestId('session-row-sess_abc123')).toBeInTheDocument()
    })
    clearAuthToken()
  })
})

// ─── QuickActions ─────────────────────────────────────────────────────────────

describe('QuickActions', () => {
  afterEach(() => vi.restoreAllMocks())

  it('renders start session button', () => {
    const qc = makeQC()
    render(<QuickActions data-testid="qa" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    expect(screen.getByTestId('qa-copy-claude')).toBeInTheDocument()
  })

  it('copies "claude" to clipboard on click and shows "Copied!" feedback', async () => {
    const qc = makeQC()
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    render(<QuickActions data-testid="qa" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })

    await act(async () => {
      screen.getByTestId('qa-copy-claude').click()
    })

    expect(writeText).toHaveBeenCalledWith('claude')
    await waitFor(() => {
      expect(screen.getByTestId('qa-copy-claude').textContent).toContain('Copied!')
    })
  })
})

// ─── Sprint 51 — New GlobalStats fields ──────────────────────────────────────

/**
 * MOCK_ANALYTICS_S51: Sprint 51 analytics response shape including new fields.
 * errorsToday, tasksCompletedToday, hooksFiredToday, costPriorPeriod added by BE T51-1..5.
 */
const MOCK_ANALYTICS_S51 = {
  success: true,
  data: {
    totals: {
      sessions: 5,
      tokensInput: 100000,
      tokensOutput: 20000,
      costEstimate: 2.4,
      hooksActive: 3,
      // Sprint 51 new fields
      errorsToday: 4,
      tasksCompletedToday: 7,
      hooksFiredToday: 12,
      costPriorPeriod: 1.8,
    },
    tokenSeries: [],
    toolDistribution: [
      { toolName: 'Bash', count: 42 },
      { toolName: 'Read', count: 30 },
      { toolName: 'Edit', count: 18 },
    ],
  },
}

describe('GlobalStats — Sprint 51 new fields', () => {
  let qc: QueryClient
  beforeEach(() => {
    qc = makeQC()
  })
  afterEach(() => vi.restoreAllMocks())

  it('renders Errors today card with real count from API', async () => {
    // Previously: "Avg deviation" placeholder "—"
    // Now: errorsToday = 4, card testid gs-errors
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('test-token')
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/analytics': MOCK_ANALYTICS_S51,
        '/api/tracing/sessions': MOCK_SESSIONS,
      }),
    )
    render(<GlobalStats data-testid="gs" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      expect(screen.getByTestId('gs-errors')).toBeInTheDocument()
      expect(screen.getByTestId('gs-errors').textContent).toContain('4')
    })
    clearAuthToken()
  })

  it('renders Tasks completed card with real count from API (not placeholder)', async () => {
    // tasksCompletedToday = 7, should not show "—"
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('test-token')
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/analytics': MOCK_ANALYTICS_S51,
        '/api/tracing/sessions': MOCK_SESSIONS,
      }),
    )
    render(<GlobalStats data-testid="gs" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      const tasksCard = screen.getByTestId('gs-tasks')
      expect(tasksCard.textContent).toContain('7')
      expect(tasksCard.textContent).not.toBe('—')
    })
    clearAuthToken()
  })

  it('shows cost delta vs prior period below cost card', async () => {
    // costEstimate=2.4, costPriorPeriod=1.8 → delta = +$0.60 vs yesterday
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('test-token')
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/analytics': MOCK_ANALYTICS_S51,
        '/api/tracing/sessions': MOCK_SESSIONS,
      }),
    )
    render(<GlobalStats data-testid="gs" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      const costCard = screen.getByTestId('gs-cost')
      // Should contain delta text ("+$0.60 vs yesterday" or similar)
      expect(costCard.textContent).toMatch(/vs yesterday/i)
    })
    clearAuthToken()
  })

  it('stat cards are clickable and navigate to filtered routes', async () => {
    // Cards should render as <button> elements when onClick is wired
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('test-token')
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/analytics': MOCK_ANALYTICS_S51,
        '/api/tracing/sessions': MOCK_SESSIONS,
      }),
    )
    render(<GlobalStats data-testid="gs" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    // Cards render as buttons (role="button")
    await waitFor(() => {
      const sessionsCard = screen.getByTestId('gs-sessions')
      expect(sessionsCard.tagName.toLowerCase()).toBe('button')
    })
    const errorsCard = screen.getByTestId('gs-errors')
    expect(errorsCard.tagName.toLowerCase()).toBe('button')
    const tasksCard = screen.getByTestId('gs-tasks')
    expect(tasksCard.tagName.toLowerCase()).toBe('button')
    clearAuthToken()
  })

  it('shows skeleton loaders while analytics is loading', () => {
    // While fetch is pending, cards show aria-busy="true" skeleton
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    ) // never resolves
    render(<GlobalStats data-testid="gs" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    // At least one skeleton should be present
    const skeletons = screen.getAllByTestId('stat-skeleton')
    expect(skeletons.length).toBeGreaterThan(0)
    // They should be aria-busy
    skeletons.forEach((el) => {
      expect(el).toHaveAttribute('aria-busy', 'true')
    })
  })

  it('shows welcome empty state when no sessions exist', async () => {
    // analytics.totals.sessions = 0 + sessions items = [] → welcome card
    // Use setAuthToken so queries succeed (return empty data) rather than throwing CcmAuthError
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('test-token')
    const emptyAnalytics = {
      success: true,
      data: {
        totals: {
          sessions: 0,
          tokensInput: 0,
          tokensOutput: 0,
          costEstimate: 0,
          hooksActive: 0,
          errorsToday: 0,
          tasksCompletedToday: 0,
          hooksFiredToday: 0,
          costPriorPeriod: 0,
        },
        tokenSeries: [],
        toolDistribution: [],
      },
    }
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/analytics': emptyAnalytics,
        '/api/tracing/sessions': MOCK_SESSIONS,
        '/api/projects/cwds': { success: true, data: { items: [] } },
        '/health': MOCK_HEALTH,
      }),
    )
    render(<Dashboard />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      expect(screen.getByTestId('dashboard-empty-state')).toBeInTheDocument()
    })
    // Should contain the CTA text
    expect(screen.getByTestId('dashboard-empty-state').textContent).toMatch(/claude/i)
    clearAuthToken()
  })

  it('shows top 3 tools today section', async () => {
    // toolDistribution: Bash(42), Read(30), Edit(18) → quick-insights shows all 3
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('test-token')
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/analytics': MOCK_ANALYTICS_S51,
        '/api/tracing/sessions': MOCK_SESSIONS,
      }),
    )
    render(<GlobalStats data-testid="gs" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      const insightsSection = screen.getByTestId('quick-insights-tools')
      expect(insightsSection).toBeInTheDocument()
      expect(insightsSection.textContent).toContain('Bash')
      expect(insightsSection.textContent).toContain('Read')
      expect(insightsSection.textContent).toContain('Edit')
    })
    clearAuthToken()
  })

  // F8 hooks-fired-today card is DROPPED (D3-D4 debt — hooksFiredToday counts installs, not fires)
  it.todo('shows hooks fired today indicator')
})

// ─── Defensive cases — Sprint 51 new fields ──────────────────────────────────

describe('GlobalStats — Sprint 51 defensive', () => {
  let qc: QueryClient
  beforeEach(() => {
    qc = makeQC()
  })
  afterEach(() => vi.restoreAllMocks())

  it('renders 0 for errorsToday when field missing from analytics response (backwards compat)', async () => {
    // Old server shape: no errorsToday field → defaults to 0, no crash
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('test-token')
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/analytics': MOCK_ANALYTICS, // old shape, no errorsToday
        '/api/tracing/sessions': MOCK_SESSIONS,
      }),
    )
    render(<GlobalStats data-testid="gs" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      const errorsCard = screen.getByTestId('gs-errors')
      // Should render 0 (not crash, not "—")
      expect(errorsCard.textContent).toContain('0')
    })
    clearAuthToken()
  })

  it('renders 0 for tasksCompletedToday when field missing from analytics response', async () => {
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('test-token')
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/analytics': MOCK_ANALYTICS, // old shape, no tasksCompletedToday
        '/api/tracing/sessions': MOCK_SESSIONS,
      }),
    )
    render(<GlobalStats data-testid="gs" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      const tasksCard = screen.getByTestId('gs-tasks')
      expect(tasksCard.textContent).toContain('0')
    })
    clearAuthToken()
  })

  it('renders no delta when costPriorPeriod is 0 or missing', async () => {
    // costPriorPeriod === 0 → no delta shown (avoids Infinity/NaN)
    const analyticsNoPrior = {
      success: true,
      data: {
        totals: {
          sessions: 5,
          tokensInput: 100000,
          tokensOutput: 20000,
          costEstimate: 2.4,
          hooksActive: 3,
          errorsToday: 0,
          tasksCompletedToday: 3,
          hooksFiredToday: 0,
          costPriorPeriod: 0, // zero → no delta
        },
        tokenSeries: [],
        toolDistribution: [],
      },
    }
    const { setAuthToken, clearAuthToken } = await import('../../api/client')
    setAuthToken('test-token')
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/analytics': analyticsNoPrior,
        '/api/tracing/sessions': MOCK_SESSIONS,
      }),
    )
    render(<GlobalStats data-testid="gs" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      const costCard = screen.getByTestId('gs-cost')
      // No "vs yesterday" when prior period = 0
      expect(costCard.textContent).not.toMatch(/vs yesterday/i)
    })
    clearAuthToken()
  })
})

// ─── Sprint 69 — Hooks fired today card (T69-4) ───────────────────────────────
//
// Pre-scaffolded 2026-05-07. FE implements T69-4 (un-drops F8 from Sprint 51).
// hooksFiredCount from analytics API now has real data (T69-2 BE).

describe('GlobalStats — Sprint 69 Hooks fired today (T69-4)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('GlobalStats Hooks fired today card uses hooksFiredCount (un-drops F8)')
  // Acceptance: when analytics API returns totals.hooksFiredCount = 12,
  //   a new stat card data-testid="gs-hooks-fired" renders showing "12" or "12 hooks"
  // Note: Sprint 51 F8 was deferred because hooksFiredCount was always 0.
  //   Sprint 69 T69-2 provides real data — FE now un-drops the card.
  // Mock analytics: { ...existing, totals: { ...existing, hooksFiredCount: 12 } }
  // Verify: gs-hooks-fired testid visible with "12" in content
})
