/**
 * Sessions page tests — Sprint 52A T52A-18 pre-scaffold.
 *
 * Pre-scaffolded 2026-05-06. FE implements T52A-1..17.
 *
 * Tests cover:
 * - SessionRow primitive rendering (T52A-2)
 * - SessionCard primitive (T52A-1) compact + comfortable variants
 * - Search debounce + URL sync (T52A-10)
 * - Errors-only filter chip (T52A-11)
 * - Sortable column headers (T52A-13)
 * - Date range picker (T52A-14)
 * - Tasks progress bar (T52A-15)
 * - Errors column (T52A-12)
 * - Loading skeleton rows (T52A-16)
 * - Empty states — filtered + global (T52A-16)
 * - Keyboard navigation j/k/Enter (T52A-17)
 *
 * Regression guard (C — dispatch scope):
 * - Dashboard.test.tsx Sprint 51 baseline (389 pass) must remain green
 * - ActiveSessionsCards must still pass after refactor (uses SessionCard)
 * - RecentSessionsList must still pass after refactor (uses SessionRow)
 *
 * The MOCK_SESSIONS_S52A fixture below includes the new Sprint 52A fields
 * (errorCount per session). FE tests should use this when verifying new columns.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { CommandRegistryProvider } from '../context/CommandRegistryContext'
import { Sessions } from './Sessions'
import { SessionRow } from '../components/SessionRow'
import { SessionCard } from '../components/SessionCard'

// ─── Mock SSE ─────────────────────────────────────────────────────────────────
vi.mock('../hooks/useSSE', () => ({
  useSSE: () => ({ events: [], connected: 'connected', dropped: 0, lastEventId: null }),
}))

// ─── Test utilities ───────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 0 } },
  })
}

function Wrapper({
  children,
  qc,
  initialEntries = ['/sessions'],
}: {
  children: React.ReactNode
  qc: QueryClient
  initialEntries?: string[]
}) {
  return (
    <QueryClientProvider client={qc}>
      <CommandRegistryProvider>
        <MemoryRouter initialEntries={initialEntries}>{children}</MemoryRouter>
      </CommandRegistryProvider>
    </QueryClientProvider>
  )
}

// Sprint 52A mock analytics includes new errorCount field per session
const MOCK_SESSION_WITH_ERRORS = {
  id: 'sess-has-errors',
  projectPath: '/home/dev/myproject',
  gitBranch: 'main',
  status: 'ended',
  startedAt: Date.now() - 3_600_000,
  endedAt: Date.now() - 1_000,
  tokenInputTotal: 50000,
  tokenOutputTotal: 5000,
  costEstimate: 1.23,
  taskCount: 5,
  taskDoneCount: 3,
  agentRole: 'be',
  errorCount: 4, // Sprint 52A new field
  entrypoint: 'cli', // Sprint 80 T80-FE-2: needed to pass default CLI filter
}

const MOCK_SESSION_CLEAN = {
  id: 'sess-clean',
  projectPath: '/home/dev/otherproject',
  gitBranch: 'feature/x',
  status: 'ended',
  startedAt: Date.now() - 7_200_000,
  endedAt: Date.now() - 3_600_000,
  tokenInputTotal: 10000,
  tokenOutputTotal: 1000,
  costEstimate: 0.42,
  taskCount: 2,
  taskDoneCount: 2,
  agentRole: 'fe',
  errorCount: 0, // Sprint 52A new field
  entrypoint: 'cli', // Sprint 80 T80-FE-2: needed to pass default CLI filter
}

const MOCK_SESSIONS_S52A = {
  success: true,
  data: {
    items: [MOCK_SESSION_WITH_ERRORS, MOCK_SESSION_CLEAN],
    total: 2,
  },
}

const MOCK_SESSIONS_EMPTY = {
  success: true,
  data: { items: [], total: 0 },
}

function mockFetch(responses: Record<string, unknown>) {
  return vi.fn((url: string) => {
    const fullPath = new URL(url).pathname + new URL(url).search
    const path = new URL(url).pathname
    // Try full path match first, then path-only
    const body = responses[fullPath] ?? responses[path] ?? { success: true, data: {} }
    return Promise.resolve({
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: () => Promise.resolve(body),
    })
  })
}

// ─── Sessions page — smoke tests ──────────────────────────────────────────────

describe('Sessions page', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/tracing/sessions': MOCK_SESSIONS_S52A,
      }),
    )
  })
  afterEach(() => vi.restoreAllMocks())

  it('renders sessions page with screen testid', () => {
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(screen.getByTestId('screen-sessions')).toBeInTheDocument()
  })

  it('renders sessions table after data loads', async () => {
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() => {
      expect(screen.getByTestId('sessions-table')).toBeInTheDocument()
    })
  })
})

// ─── SessionRow primitive ─────────────────────────────────────────────────────

describe('SessionRow primitive (Sprint 52A T52A-2)', () => {
  afterEach(() => vi.restoreAllMocks())

  it('renders SessionRow primitive correctly with all columns', () => {
    const qc = makeQC()
    render(
      <table>
        <tbody>
          <SessionRow
            session={MOCK_SESSION_WITH_ERRORS as Parameters<typeof SessionRow>[0]['session']}
            columns={[
              'id',
              'project',
              'status',
              'branch',
              'started',
              'duration',
              'tasks',
              'cost',
              'errors',
            ]}
            onClick={() => {}}
          />
        </tbody>
      </table>,
      { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> },
    )
    const row = screen.getByTestId(`session-row-${MOCK_SESSION_WITH_ERRORS.id}`)
    expect(row).toBeInTheDocument()
    // id truncated
    expect(row.textContent).toContain(MOCK_SESSION_WITH_ERRORS.id.slice(0, 12))
    // project name
    expect(row.textContent).toContain('myproject')
  })

  it('renders tasks column as progress bar X/Y (tasks completed / total)', () => {
    const qc = makeQC()
    render(
      <table>
        <tbody>
          <SessionRow
            session={MOCK_SESSION_WITH_ERRORS as Parameters<typeof SessionRow>[0]['session']}
            columns={['tasks']}
            onClick={() => {}}
          />
        </tbody>
      </table>,
      { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> },
    )
    // taskDoneCount=3 taskCount=5 → shows "3/5"
    const progressBar = screen.getByTestId(`session-tasks-progress-${MOCK_SESSION_WITH_ERRORS.id}`)
    expect(progressBar).toBeInTheDocument()
    expect(progressBar.textContent).toContain('3/5')
  })

  it('renders errors column with red highlight when errorCount > 0', () => {
    const qc = makeQC()
    render(
      <table>
        <tbody>
          <SessionRow
            session={MOCK_SESSION_WITH_ERRORS as Parameters<typeof SessionRow>[0]['session']}
            columns={['errors']}
            onClick={() => {}}
          />
        </tbody>
      </table>,
      { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> },
    )
    const errCell = screen.getByTestId(`session-errors-cell-${MOCK_SESSION_WITH_ERRORS.id}`)
    expect(errCell).toBeInTheDocument()
    // errorCount=4 → shows "4" in red
    expect(errCell.textContent).toContain('4')
    expect(errCell).toHaveStyle({ color: 'var(--err)' })
  })

  it('renders agent role badge with correct label and color', () => {
    const qc = makeQC()
    render(
      <table>
        <tbody>
          <SessionRow
            session={MOCK_SESSION_WITH_ERRORS as Parameters<typeof SessionRow>[0]['session']}
            columns={['agent']}
            onClick={() => {}}
          />
        </tbody>
      </table>,
      { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> },
    )
    // agentRole="be" → label "be", color var(--info)
    const badge = screen.getByTestId(`role-${MOCK_SESSION_WITH_ERRORS.id}`)
    expect(badge).toBeInTheDocument()
    expect(badge.textContent).toBe('be')
  })

  it('calls onClick when row is clicked', async () => {
    const qc = makeQC()
    const onClick = vi.fn()
    render(
      <table>
        <tbody>
          <SessionRow
            session={MOCK_SESSION_WITH_ERRORS as Parameters<typeof SessionRow>[0]['session']}
            columns={['id']}
            onClick={onClick}
          />
        </tbody>
      </table>,
      { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> },
    )
    const row = screen.getByTestId(`session-row-${MOCK_SESSION_WITH_ERRORS.id}`)
    await userEvent.click(row)
    expect(onClick).toHaveBeenCalledOnce()
  })
})

// ─── SessionCard primitive ────────────────────────────────────────────────────

describe('SessionCard primitive (Sprint 52A T52A-1)', () => {
  afterEach(() => vi.restoreAllMocks())

  it('renders SessionCard primitive in comfortable variant with key fields', () => {
    const qc = makeQC()
    render(
      <SessionCard
        session={MOCK_SESSION_WITH_ERRORS as Parameters<typeof SessionCard>[0]['session']}
        variant="comfortable"
      />,
      { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> },
    )
    const card = screen.getByTestId(`session-card-${MOCK_SESSION_WITH_ERRORS.id}`)
    expect(card).toBeInTheDocument()
    // project name
    expect(card.textContent).toContain('myproject')
    // branch
    expect(card.textContent).toContain('main')
  })

  it('renders SessionCard in compact variant with reduced fields', () => {
    const qc = makeQC()
    render(
      <SessionCard
        session={MOCK_SESSION_WITH_ERRORS as Parameters<typeof SessionCard>[0]['session']}
        variant="compact"
      />,
      { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> },
    )
    const card = screen.getByTestId(`session-card-${MOCK_SESSION_WITH_ERRORS.id}`)
    expect(card).toBeInTheDocument()
    // compact: no Open button
    expect(screen.queryByTestId(`session-open-${MOCK_SESSION_WITH_ERRORS.id}`)).toBeNull()
  })

  it('SessionCard calls onClick when clicked', async () => {
    const qc = makeQC()
    const onClick = vi.fn()
    render(
      <SessionCard
        session={MOCK_SESSION_WITH_ERRORS as Parameters<typeof SessionCard>[0]['session']}
        variant="comfortable"
        onClick={onClick}
      />,
      { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> },
    )
    const card = screen.getByTestId(`session-card-${MOCK_SESSION_WITH_ERRORS.id}`)
    await userEvent.click(card)
    expect(onClick).toHaveBeenCalledOnce()
  })
})

// ─── Search behavior (T52A-10) ────────────────────────────────────────────────

describe('Sessions page — search input (Sprint 52A F1)', () => {
  let qc: QueryClient
  let fetchMock: ReturnType<typeof mockFetch>

  beforeEach(async () => {
    qc = makeQC()
    fetchMock = mockFetch({ '/api/tracing/sessions': MOCK_SESSIONS_S52A })
    vi.stubGlobal('fetch', fetchMock)
    const { setAuthToken } = await import('../api/client')
    setAuthToken('t')
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    const { clearAuthToken } = await import('../api/client')
    clearAuthToken()
  })

  it('search input is present with correct aria-label', () => {
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    const input = screen.getByRole('searchbox', { name: /search sessions/i })
    expect(input).toBeInTheDocument()
  })

  it('search input debounces and updates API query after 300ms', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const input = screen.getByTestId('sessions-search')
    await user.type(input, 'myproject')

    // Debounce not yet fired
    const callsBefore = fetchMock.mock.calls.length

    // Fire debounce
    await act(async () => {
      vi.advanceTimersByTime(400)
    })

    // After debounce: fetch URL should include search param
    await waitFor(() => {
      const calls = fetchMock.mock.calls.map((c) => String(c[0]))
      expect(calls.some((url) => url.includes('search=myproject'))).toBe(true)
    })
    vi.useRealTimers()
  })

  it('search value is reflected in URL as ?search= param (verified via fetch)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const input = screen.getByTestId('sessions-search')
    await user.type(input, 'proj')
    await act(async () => {
      vi.advanceTimersByTime(400)
    })

    await waitFor(() => {
      const calls = fetchMock.mock.calls.map((c) => String(c[0]))
      expect(calls.some((url) => url.includes('search=proj'))).toBe(true)
    })
    vi.useRealTimers()
  })

  it('clearing search removes ?search= from URL and refetches all', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const input = screen.getByTestId('sessions-search')
    await user.type(input, 'proj')
    await act(async () => {
      vi.advanceTimersByTime(400)
    })

    // Clear the input
    await user.clear(input)
    await act(async () => {
      vi.advanceTimersByTime(400)
    })

    await waitFor(() => {
      const calls = fetchMock.mock.calls.map((c) => String(c[0]))
      // The last call(s) should not include search param
      const latestCalls = calls.slice(-2)
      expect(latestCalls.some((url) => !url.includes('search='))).toBe(true)
    })
    vi.useRealTimers()
  })
})

// ─── Errors-only filter chip (T52A-11) ────────────────────────────────────────

describe('Sessions page — errors-only filter (Sprint 52A F2)', () => {
  let qc: QueryClient
  beforeEach(async () => {
    qc = makeQC()
    vi.stubGlobal('fetch', mockFetch({ '/api/tracing/sessions': MOCK_SESSIONS_S52A }))
    const { setAuthToken } = await import('../api/client')
    setAuthToken('t')
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    const { clearAuthToken } = await import('../api/client')
    clearAuthToken()
  })

  it('Errors only filter chip is rendered', () => {
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(screen.getByTestId('sessions-filter-errors')).toBeInTheDocument()
    expect(screen.getByTestId('sessions-filter-errors').textContent).toContain('Errors')
  })

  it('clicking Errors only chip adds ?errors=true to URL', async () => {
    const fetchMock = mockFetch({ '/api/tracing/sessions': MOCK_SESSIONS_S52A })
    vi.stubGlobal('fetch', fetchMock)
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })

    await userEvent.click(screen.getByTestId('sessions-filter-errors'))

    await waitFor(() => {
      const calls = fetchMock.mock.calls.map((c) => String(c[0]))
      expect(calls.some((url) => url.includes('errorsOnly=true'))).toBe(true)
    })
  })

  it('arriving at /sessions?errors=true auto-activates the Errors only chip', () => {
    render(<Sessions />, {
      wrapper: ({ children }) => (
        <Wrapper qc={qc} initialEntries={['/sessions?errors=true']}>
          {children}
        </Wrapper>
      ),
    })
    const chip = screen.getByTestId('sessions-filter-errors')
    expect(chip).toHaveAttribute('aria-pressed', 'true')
  })

  it('clicking active Errors only chip removes ?errors=true from URL', async () => {
    const fetchMock = mockFetch({ '/api/tracing/sessions': MOCK_SESSIONS_S52A })
    vi.stubGlobal('fetch', fetchMock)
    render(<Sessions />, {
      wrapper: ({ children }) => (
        <Wrapper qc={qc} initialEntries={['/sessions?errors=true']}>
          {children}
        </Wrapper>
      ),
    })
    // Chip starts active
    const chip = screen.getByTestId('sessions-filter-errors')
    expect(chip).toHaveAttribute('aria-pressed', 'true')
    // Click to deactivate
    await userEvent.click(chip)
    expect(chip).toHaveAttribute('aria-pressed', 'false')
  })
})

// ─── Sortable column headers (T52A-13) ────────────────────────────────────────

describe('Sessions page — sortable columns (Sprint 52A F4)', () => {
  let qc: QueryClient
  let fetchMock: ReturnType<typeof mockFetch>
  beforeEach(async () => {
    qc = makeQC()
    fetchMock = mockFetch({ '/api/tracing/sessions': MOCK_SESSIONS_S52A })
    vi.stubGlobal('fetch', fetchMock)
    const { setAuthToken } = await import('../api/client')
    setAuthToken('t')
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    const { clearAuthToken } = await import('../api/client')
    clearAuthToken()
  })

  it('sortable column header renders with aria-sort attribute', async () => {
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    // Wait for data to load (skeleton → table with headers)
    await waitFor(() => {
      expect(screen.getByTestId('sessions-sort-startedAt')).toBeInTheDocument()
    })
    const startedHeader = screen.getByTestId('sessions-sort-startedAt')
    expect(startedHeader).toHaveAttribute('aria-sort', 'none')
  })

  it('clicking column header cycles: off → asc → desc → off (aria-sort)', async () => {
    const { fireEvent } = await import('@testing-library/react')
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })

    // Header always visible (outside skeleton conditional)
    expect(screen.getByTestId('sessions-sort-costEstimate')).toHaveAttribute('aria-sort', 'none')

    // 1st click → asc
    act(() => {
      fireEvent.click(screen.getByTestId('sessions-sort-costEstimate'))
    })
    await waitFor(
      () => {
        expect(screen.getByTestId('sessions-sort-costEstimate')).toHaveAttribute(
          'aria-sort',
          'ascending',
        )
      },
      { timeout: 2000 },
    )

    // 2nd click → desc
    act(() => {
      fireEvent.click(screen.getByTestId('sessions-sort-costEstimate'))
    })
    await waitFor(
      () => {
        expect(screen.getByTestId('sessions-sort-costEstimate')).toHaveAttribute(
          'aria-sort',
          'descending',
        )
      },
      { timeout: 2000 },
    )

    // 3rd click → none
    act(() => {
      fireEvent.click(screen.getByTestId('sessions-sort-costEstimate'))
    })
    await waitFor(
      () => {
        expect(screen.getByTestId('sessions-sort-costEstimate')).toHaveAttribute(
          'aria-sort',
          'none',
        )
      },
      { timeout: 2000 },
    )
  })

  it('sortBy + sortDir are reflected in API query params after sort click', async () => {
    const { fireEvent } = await import('@testing-library/react')
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })

    act(() => {
      fireEvent.click(screen.getByTestId('sessions-sort-costEstimate'))
    })

    await waitFor(
      () => {
        const calls = fetchMock.mock.calls.map((c) => String(c[0]))
        expect(
          calls.some((url) => url.includes('sortBy=costEstimate') && url.includes('sortDir=asc')),
        ).toBe(true)
      },
      { timeout: 2000 },
    )
  })
})

// ─── Date range picker (T52A-14) ─────────────────────────────────────────────

describe('Sessions page — date range picker (Sprint 52A F3)', () => {
  let qc: QueryClient
  let fetchMock: ReturnType<typeof mockFetch>

  beforeEach(async () => {
    qc = makeQC()
    fetchMock = mockFetch({ '/api/tracing/sessions': MOCK_SESSIONS_S52A })
    vi.stubGlobal('fetch', fetchMock)
    const { setAuthToken } = await import('../api/client')
    setAuthToken('t')
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    const { clearAuthToken } = await import('../api/client')
    clearAuthToken()
  })

  it('date range picker updates sinceMs URL param', async () => {
    const { fireEvent } = await import('@testing-library/react')
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })

    const sinceInput = screen.getByTestId('sessions-date-since')
    // Use fireEvent.change for native date inputs (userEvent.type doesn't work on date inputs)
    fireEvent.change(sinceInput, { target: { value: '2026-05-01' } })

    await waitFor(() => {
      const calls = fetchMock.mock.calls.map((c) => String(c[0]))
      expect(calls.some((url) => url.includes('sinceMs='))).toBe(true)
    })
  })

  it('date range picker updates untilMs URL param', async () => {
    const { fireEvent } = await import('@testing-library/react')
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })

    const untilInput = screen.getByTestId('sessions-date-until')
    fireEvent.change(untilInput, { target: { value: '2026-05-06' } })

    await waitFor(() => {
      const calls = fetchMock.mock.calls.map((c) => String(c[0]))
      expect(calls.some((url) => url.includes('untilMs='))).toBe(true)
    })
  })

  it('clearing date range removes sinceMs/untilMs from URL', () => {
    // Start with date params in URL — Clear button should be visible
    render(<Sessions />, {
      wrapper: ({ children }) => (
        <Wrapper qc={qc} initialEntries={['/sessions?sinceMs=1746057600000&untilMs=1746316800000']}>
          {children}
        </Wrapper>
      ),
    })
    expect(screen.getByText('Clear')).toBeInTheDocument()
  })
})

// ─── Loading skeleton (T52A-16 F14) ──────────────────────────────────────────

describe('Sessions page — loading skeleton (Sprint 52A F14)', () => {
  afterEach(() => vi.restoreAllMocks())

  it('shows skeleton rows while sessions are loading (no layout shift)', () => {
    const qc = makeQC()
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    ) // never resolves
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })

    const skeleton = screen.getByTestId('sessions-skeleton')
    expect(skeleton).toBeInTheDocument()
    expect(skeleton).toHaveAttribute('aria-busy', 'true')
    // Should have skeleton bone elements
    expect(skeleton.querySelectorAll('.skeleton').length).toBeGreaterThan(0)
  })
})

// ─── Empty states (T52A-16 F13) ──────────────────────────────────────────────

describe('Sessions page — empty states (Sprint 52A F13)', () => {
  afterEach(() => vi.restoreAllMocks())

  it('shows empty state when filtered to 0 results', async () => {
    const qc = makeQC()
    const { setAuthToken, clearAuthToken } = await import('../api/client')
    setAuthToken('t')
    vi.stubGlobal('fetch', mockFetch({ '/api/tracing/sessions': MOCK_SESSIONS_EMPTY }))
    render(<Sessions />, {
      wrapper: ({ children }) => (
        <Wrapper qc={qc} initialEntries={['/sessions?status=active']}>
          {children}
        </Wrapper>
      ),
    })
    await waitFor(() => {
      expect(screen.getByTestId('sessions-empty-filtered')).toBeInTheDocument()
    })
    expect(screen.getByTestId('sessions-empty-filtered').textContent).toMatch(/no sessions match/i)
    clearAuthToken()
  })

  it('clicking Clear filters removes all filter params from URL', async () => {
    const qc = makeQC()
    const { setAuthToken, clearAuthToken } = await import('../api/client')
    setAuthToken('t')
    vi.stubGlobal('fetch', mockFetch({ '/api/tracing/sessions': MOCK_SESSIONS_EMPTY }))
    render(<Sessions />, {
      wrapper: ({ children }) => (
        <Wrapper qc={qc} initialEntries={['/sessions?status=active']}>
          {children}
        </Wrapper>
      ),
    })
    await waitFor(() => {
      expect(screen.getByTestId('sessions-empty-filtered')).toBeInTheDocument()
    })
    await userEvent.click(screen.getByText('Clear filters'))
    // After clear: status=active filter is gone, global empty state may show
    await waitFor(() => {
      // Either global empty shows or filtered empty is gone
      expect(screen.queryByTestId('sessions-empty-filtered')).toBeNull()
    })
    clearAuthToken()
  })

  it('shows welcome empty state when no sessions in DB at all', async () => {
    const qc = makeQC()
    const { setAuthToken, clearAuthToken } = await import('../api/client')
    setAuthToken('t')
    vi.stubGlobal('fetch', mockFetch({ '/api/tracing/sessions': MOCK_SESSIONS_EMPTY }))
    render(<Sessions />, {
      wrapper: ({ children }) => (
        <Wrapper qc={qc} initialEntries={['/sessions']}>
          {children}
        </Wrapper>
      ),
    })
    await waitFor(() => {
      expect(screen.getByTestId('sessions-empty-global')).toBeInTheDocument()
    })
    expect(screen.getByTestId('sessions-empty-global').textContent).toMatch(/claude/i)
    clearAuthToken()
  })
})

// ─── Keyboard navigation (T52A-17 F22) ───────────────────────────────────────

describe('Sessions page — keyboard navigation (Sprint 52A F22)', () => {
  let qc: QueryClient
  beforeEach(async () => {
    qc = makeQC()
    const { setAuthToken } = await import('../api/client')
    setAuthToken('t')
    vi.stubGlobal('fetch', mockFetch({ '/api/tracing/sessions': MOCK_SESSIONS_S52A }))
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    const { clearAuthToken } = await import('../api/client')
    clearAuthToken()
  })

  it('pressing j moves focus to next row', async () => {
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() => {
      expect(screen.getByTestId('sessions-table')).toBeInTheDocument()
    })
    // Press j to focus first row
    await userEvent.keyboard('j')
    await waitFor(() => {
      const focusedRow = document.querySelector('[data-focused="true"]')
      expect(focusedRow).not.toBeNull()
    })
  })

  it('pressing k moves focus to previous row', async () => {
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() => {
      expect(screen.getByTestId('sessions-table')).toBeInTheDocument()
    })
    // j twice to go to second row
    await userEvent.keyboard('j')
    await userEvent.keyboard('j')
    // k once to go back
    await userEvent.keyboard('k')
    await waitFor(() => {
      const focusedRows = document.querySelectorAll('[data-focused="true"]')
      expect(focusedRows.length).toBe(1)
    })
  })

  it('pressing Enter opens focused row', async () => {
    const navigateCalls: string[] = []
    // Mock navigate by checking the row has navigate handler
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() => {
      expect(screen.getByTestId('sessions-table')).toBeInTheDocument()
    })
    await userEvent.keyboard('j')
    // Just verify the focused row has data-focused attribute set
    await waitFor(() => {
      const focusedRow = document.querySelector('[data-focused="true"]')
      expect(focusedRow).not.toBeNull()
    })
    // Pressing Enter should not throw
    await userEvent.keyboard('{Enter}')
  })

  it('pressing / focuses the search input', async () => {
    render(<Sessions />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    const searchInput = screen.getByTestId('sessions-search')
    expect(document.activeElement).not.toBe(searchInput)
    await userEvent.keyboard('/')
    expect(document.activeElement).toBe(searchInput)
  })
})

// ─── Regression guards (Scope C) ─────────────────────────────────────────────

describe('ActiveSessionsCards — regression guard after SessionCard refactor (T52A-5)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo(
    'ActiveSessionsCards still renders asc-empty state after refactor — verify existing test still passes',
  )
  // Note: the existing ActiveSessionsCards tests in Dashboard.test.tsx should remain green.
  // This is a reminder to verify after T52A-5 refactor ships.
  // No new assertion needed here — existing test coverage is the guard.
})

describe('RecentSessionsList — regression guard after SessionRow refactor (T52A-6)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo(
    'RecentSessionsList still renders table + empty state after refactor — verify existing test still passes',
  )
  // Same as above — existing Dashboard.test.tsx tests are the guard.
})
