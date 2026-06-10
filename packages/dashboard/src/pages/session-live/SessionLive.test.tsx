/**
 * Session Live (Screen 2) tests — Sprint 7 / T37.
 * ≥ 14 tests: page render, 404 handling, sub-components, SSE event types, empty states.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { CommandRegistryProvider } from '../../context/CommandRegistryContext'
import { SessionLive } from '../SessionLive'
import { Sessions } from '../Sessions'
import { TaskKanban } from './TaskKanban'
import { PlanPanel } from './PlanPanel'
import { LiveFeed } from './LiveFeed'
import { ActiveToolIndicator } from './ActiveToolIndicator'
import { SessionStats } from './SessionStats'
import { SessionHeader } from './SessionHeader'
import { setAuthToken, clearAuthToken } from '../../api/client'
import type { Task, Plan, Session } from '../../api/client'

// ─── Mock SSE ─────────────────────────────────────────────────────────────────
vi.mock('../../hooks/useSSE', () => ({
  useSSE: vi.fn(() => ({ events: [], connected: 'connected', dropped: 0, lastEventId: null })),
}))

// ─── Test utilities ───────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

function SessionWrapper({ id, qc }: { id: string; qc: QueryClient }) {
  return (
    <QueryClientProvider client={qc}>
      <CommandRegistryProvider>
        <MemoryRouter initialEntries={[`/sessions/${id}`]}>
          <Routes>
            <Route path="/sessions/:id" element={<SessionLive />} />
            <Route path="/" element={<div>Dashboard</div>} />
          </Routes>
        </MemoryRouter>
      </CommandRegistryProvider>
    </QueryClientProvider>
  )
}

function SessionsWrapper({ qc }: { qc: QueryClient }) {
  return (
    <QueryClientProvider client={qc}>
      <CommandRegistryProvider>
        <MemoryRouter initialEntries={['/sessions']}>
          <Routes>
            <Route path="/sessions" element={<Sessions />} />
            <Route path="/sessions/:id" element={<SessionLive />} />
          </Routes>
        </MemoryRouter>
      </CommandRegistryProvider>
    </QueryClientProvider>
  )
}

const MOCK_SESSION = {
  id: 'sess_abc123',
  projectPath: '/home/user/my-project',
  status: 'active',
  tokenInputTotal: 50000,
  tokenOutputTotal: 5000,
  startedAt: Date.now() - 60000,
  endedAt: null,
  logLevel: 'standard',
}

function mockFetch(responses: Record<string, unknown>, token = true) {
  if (token) {
    setAuthToken('test-token')
  }
  return vi.fn((url: string) => {
    const path = new URL(url).pathname
    const body = responses[path] ?? { success: true, data: null }
    return Promise.resolve({
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: () => Promise.resolve(body),
    })
  })
}

// ─── SessionLive page ─────────────────────────────────────────────────────────

describe('SessionLive page', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test-token')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('renders session-live testid when session loads', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/tracing/sessions/sess_abc123': { success: true, data: MOCK_SESSION }, // Sprint 8E
        '/api/tracing/sessions/sess_abc123/tasks': { success: true, data: [] }, // Sprint 8E
        '/api/tracing/sessions/sess_abc123/plans': { success: true, data: [] }, // CARVE-OUT: plans stays on legacy
      }),
    )
    render(<SessionWrapper id="sess_abc123" qc={qc} />)
    await waitFor(() => {
      expect(screen.getByTestId('screen-session-live')).toBeInTheDocument()
    })
  })

  it('renders session header with project name', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/tracing/sessions/sess_abc123': { success: true, data: MOCK_SESSION }, // Sprint 8E
        '/api/tracing/sessions/sess_abc123/tasks': { success: true, data: [] }, // Sprint 8E
        '/api/tracing/sessions/sess_abc123/plans': { success: true, data: [] }, // CARVE-OUT: plans stays on legacy
      }),
    )
    render(<SessionWrapper id="sess_abc123" qc={qc} />)
    await waitFor(() => {
      expect(screen.getByTestId('session-header')).toBeInTheDocument()
    })
  })

  it('shows 404 message when session not found', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: false,
          status: 404,
          headers: { get: () => null },
          json: () =>
            Promise.resolve({
              success: false,
              error: { code: 'not_found', message: 'Session not found' },
            }),
        }),
      ),
    )
    render(<SessionWrapper id="sess_nonexistent" qc={qc} />)
    await waitFor(() => {
      expect(screen.getByTestId('session-not-found')).toBeInTheDocument()
    })
  })

  it('shows SSE disconnect banner when disconnected', async () => {
    const { useSSE } = await import('../../hooks/useSSE')
    vi.mocked(useSSE).mockReturnValue({
      events: [],
      connected: 'disconnected',
      dropped: 0,
      lastEventId: null,
    })

    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/tracing/sessions/sess_abc123': { success: true, data: MOCK_SESSION }, // Sprint 8E
        '/api/tracing/sessions/sess_abc123/tasks': { success: true, data: [] }, // Sprint 8E
        '/api/tracing/sessions/sess_abc123/plans': { success: true, data: [] }, // CARVE-OUT
      }),
    )
    render(<SessionWrapper id="sess_abc123" qc={qc} />)
    await waitFor(() => {
      expect(screen.getByTestId('sse-disconnect-banner')).toBeInTheDocument()
    })
  })

  it('renders task kanban, live feed, and plan panel', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/tracing/sessions/sess_abc123': { success: true, data: MOCK_SESSION }, // Sprint 8E
        '/api/tracing/sessions/sess_abc123/tasks': { success: true, data: [] }, // Sprint 8E
        '/api/tracing/sessions/sess_abc123/plans': { success: true, data: [] }, // CARVE-OUT
      }),
    )
    render(<SessionWrapper id="sess_abc123" qc={qc} />)
    await waitFor(() => {
      expect(screen.getByTestId('task-kanban')).toBeInTheDocument()
      expect(screen.getByTestId('live-feed')).toBeInTheDocument()
      expect(screen.getByTestId('plan-panel')).toBeInTheDocument()
    })
  })
})

// ─── Sessions list page ────────────────────────────────────────────────────────

describe('Sessions list page', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test-token')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('renders sessions screen testid', () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({ '/api/tracing/sessions': { success: true, data: { items: [], total: 0 } } }),
    )
    render(<SessionsWrapper qc={qc} />)
    expect(screen.getByTestId('screen-sessions')).toBeInTheDocument()
  })

  it('shows sessions table when data available', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/tracing/sessions': { success: true, data: { items: [MOCK_SESSION], total: 1 } },
      }),
    )
    render(<SessionsWrapper qc={qc} />)
    await waitFor(() => {
      expect(screen.getByTestId('sessions-table')).toBeInTheDocument()
    })
  })
})

// ─── TaskKanban ───────────────────────────────────────────────────────────────

describe('TaskKanban', () => {
  const tasks: Task[] = [
    { id: 'task_1', sessionId: 'sess_1', title: 'Setup project', status: 'done', toolCallCount: 5 },
    {
      id: 'task_2',
      sessionId: 'sess_1',
      title: 'Implement feature',
      status: 'in_progress',
      toolCallCount: 12,
    },
    {
      id: 'task_3',
      sessionId: 'sess_1',
      title: 'Write tests',
      status: 'pending',
      toolCallCount: 0,
    },
    { id: 'task_4', sessionId: 'sess_1', title: 'Fix bug', status: 'blocked', toolCallCount: 2 },
  ]

  function KanbanWrapper() {
    return (
      <MemoryRouter>
        <CommandRegistryProvider>
          <TaskKanban tasks={tasks} data-testid="kb" />
        </CommandRegistryProvider>
      </MemoryRouter>
    )
  }

  it('renders 4 columns', () => {
    render(<KanbanWrapper />)
    expect(screen.getByTestId('kanban-col-pending')).toBeInTheDocument()
    expect(screen.getByTestId('kanban-col-in_progress')).toBeInTheDocument()
    expect(screen.getByTestId('kanban-col-blocked')).toBeInTheDocument()
    expect(screen.getByTestId('kanban-col-done')).toBeInTheDocument()
  })

  it('renders task cards in correct columns', () => {
    render(<KanbanWrapper />)
    expect(screen.getByTestId('task-card-task_1')).toBeInTheDocument()
    expect(screen.getByTestId('task-card-task_2')).toBeInTheDocument()
  })

  it('renders empty state when no tasks', () => {
    render(
      <MemoryRouter>
        <CommandRegistryProvider>
          <TaskKanban tasks={[]} data-testid="kb" />
        </CommandRegistryProvider>
      </MemoryRouter>,
    )
    expect(screen.getByTestId('kb')).toBeInTheDocument()
  })
})

// ─── PlanPanel ────────────────────────────────────────────────────────────────

describe('PlanPanel', () => {
  const mockPlan: Plan = {
    id: 'plan_1',
    sessionId: 'sess_1',
    content: '# Plan\n1. Step one\n2. Step two',
    version: 1,
    createdAt: Date.now(),
  }

  it('shows plan content when plan provided', () => {
    render(<PlanPanel plan={mockPlan} data-testid="pp" />)
    expect(screen.getByTestId('pp-content')).toHaveTextContent('Step one')
  })

  it('shows empty state when no plan', () => {
    render(<PlanPanel plan={null} data-testid="pp" />)
    expect(screen.getByTestId('pp-empty')).toBeInTheDocument()
  })
})

// ─── LiveFeed ─────────────────────────────────────────────────────────────────

describe('LiveFeed', () => {
  it('shows empty state when no events', () => {
    render(
      <MemoryRouter>
        <LiveFeed events={[]} sessionId="sess_1" data-testid="lf" />
      </MemoryRouter>,
    )
    expect(screen.getByTestId('lf-list')).toHaveTextContent('Waiting for first event')
  })

  it('renders events in the list', () => {
    const events = [
      {
        id: '1',
        type: 'tool_call',
        data: { sessionId: 'sess_1', toolName: 'Bash' },
        receivedAt: Date.now(),
      },
    ]
    render(
      <MemoryRouter>
        <LiveFeed events={events} sessionId="sess_1" data-testid="lf" />
      </MemoryRouter>,
    )
    expect(screen.getByTestId('feed-event-0')).toBeInTheDocument()
  })
})

// ─── ActiveToolIndicator ──────────────────────────────────────────────────────

describe('ActiveToolIndicator', () => {
  it('renders tool name and elapsed time', () => {
    render(
      <ActiveToolIndicator
        tool={{ toolName: 'Bash', startedAt: Date.now() - 2000 }}
        data-testid="ati"
      />,
    )
    expect(screen.getByTestId('ati')).toBeInTheDocument()
    expect(screen.getByTestId('ati-elapsed')).toBeInTheDocument()
  })

  it('renders nothing when tool is null', () => {
    const { container } = render(<ActiveToolIndicator tool={null} data-testid="ati" />)
    expect(container.firstChild).toBeNull()
  })
})

// ─── Sprint 52B — SessionStats refactor + Errors card (T52B-1 + T52B-2) ─────

const MOCK_SESSION_52B: Session & { errorCount?: number } = {
  id: 'sess_abc123',
  projectPath: '/home/user/my-project',
  status: 'active',
  tokenInputTotal: 50000,
  tokenOutputTotal: 5000,
  startedAt: Date.now() - 60000,
  endedAt: null,
  logLevel: 'standard',
  errorCount: 0,
}

function SimpleWrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={makeQC()}>
      <CommandRegistryProvider>
        <MemoryRouter>{children}</MemoryRouter>
      </CommandRegistryProvider>
    </QueryClientProvider>
  )
}

describe('SessionStats — Sprint 52B refactor + Errors card', () => {
  afterEach(() => vi.restoreAllMocks())

  it('SessionStats uses StatTile primitive — renders stat-tokens, stat-cost, stat-active-task, stat-errors-count', () => {
    render(<SessionStats session={MOCK_SESSION_52B} tasks={[]} />, { wrapper: SimpleWrapper })
    // All 4 stat tiles present (no longer "stat-deviation")
    expect(screen.getByTestId('stat-tokens')).toBeInTheDocument()
    expect(screen.getByTestId('stat-cost')).toBeInTheDocument()
    expect(screen.getByTestId('stat-active-task')).toBeInTheDocument()
    expect(screen.getByTestId('stat-errors-count')).toBeInTheDocument()
    // Deviation testid no longer exists
    expect(screen.queryByText('Deviation')).toBeNull()
  })

  it('SessionStats renders Errors card with errorCount=0 (replaces Deviation)', () => {
    render(<SessionStats session={{ ...MOCK_SESSION_52B, errorCount: 0 }} tasks={[]} />, {
      wrapper: SimpleWrapper,
    })
    const errCard = screen.getByTestId('stat-errors-count')
    expect(errCard).toBeInTheDocument()
    // Shows 0 (not "—" placeholder)
    expect(errCard.textContent).toContain('0')
  })

  it('SessionStats Errors card shows "no errors" delta when count = 0', () => {
    render(<SessionStats session={{ ...MOCK_SESSION_52B, errorCount: 0 }} tasks={[]} />, {
      wrapper: SimpleWrapper,
    })
    expect(screen.getByTestId('stat-errors-count').textContent).toContain('no errors')
  })

  it('SessionStats Errors card shows "view errors" delta when count > 0', () => {
    render(<SessionStats session={{ ...MOCK_SESSION_52B, errorCount: 4 }} tasks={[]} />, {
      wrapper: SimpleWrapper,
    })
    const errCard = screen.getByTestId('stat-errors-count')
    expect(errCard.textContent).toContain('4')
    expect(errCard.textContent).toContain('view errors')
  })

  it('SessionStats Errors card defaults to 0 when errorCount is undefined (backwards compat)', () => {
    const sessionNoErrorField = { ...MOCK_SESSION_52B }
    // Remove errorCount to simulate old server payload
    const { errorCount: _drop, ...sessionWithout } = sessionNoErrorField
    render(<SessionStats session={sessionWithout as Session} tasks={[]} />, {
      wrapper: SimpleWrapper,
    })
    const errCard = screen.getByTestId('stat-errors-count')
    expect(errCard.textContent).toContain('0')
  })
})

// ─── Sprint 52B — SessionHeader features (T52B-3..6) ─────────────────────────

describe('SessionHeader — Sprint 52B features', () => {
  afterEach(() => vi.restoreAllMocks())

  it('SessionHeader has Copy session ID button', () => {
    render(<SessionHeader session={MOCK_SESSION_52B as Session} />, { wrapper: SimpleWrapper })
    expect(screen.getByTestId('session-copy-link')).toBeInTheDocument()
  })

  it('Click Copy → clipboard.writeText called with session.id', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    render(<SessionHeader session={MOCK_SESSION_52B as Session} />, { wrapper: SimpleWrapper })
    await userEvent.click(screen.getByTestId('session-copy-link'))
    expect(writeText).toHaveBeenCalledWith(MOCK_SESSION_52B.id)
    // Button shows "Copied!" feedback
    await waitFor(() => {
      expect(screen.getByTestId('session-copy-link').textContent).toContain('Copied')
    })
  })

  it('SessionHeader project name is clickable', () => {
    render(<SessionHeader session={MOCK_SESSION_52B as Session} />, { wrapper: SimpleWrapper })
    const projectLink = screen.getByTestId('session-project-link')
    expect(projectLink).toBeInTheDocument()
    expect(projectLink.tagName.toLowerCase()).toBe('button')
  })

  it('SessionHeader branch is clickable when gitBranch is set', () => {
    render(<SessionHeader session={{ ...(MOCK_SESSION_52B as Session), gitBranch: 'main' }} />, {
      wrapper: SimpleWrapper,
    })
    expect(screen.getByTestId('session-branch-link')).toBeInTheDocument()
  })

  it('SessionHeader branch link not rendered when gitBranch is absent', () => {
    const noGitBranch = { ...(MOCK_SESSION_52B as Session) }
    delete noGitBranch.gitBranch
    render(<SessionHeader session={noGitBranch} />, { wrapper: SimpleWrapper })
    expect(screen.queryByTestId('session-branch-link')).toBeNull()
  })

  it('SessionHeader shows "started Nh ago" relative time', () => {
    // Session started 2h ago
    const session = {
      ...(MOCK_SESSION_52B as Session),
      startedAt: Date.now() - 2 * 60 * 60 * 1000,
    }
    render(<SessionHeader session={session} />, { wrapper: SimpleWrapper })
    const agoEl = screen.getByTestId('session-started-ago')
    expect(agoEl).toBeInTheDocument()
    expect(agoEl.textContent).toMatch(/started|ended/)
    expect(agoEl.textContent).toMatch(/ago|just now/)
  })
})

// ─── Sprint 52B — LiveFeed features (T52B-7..9) ───────────────────────────────

const ERROR_EVENT = {
  id: 'evt-1',
  type: 'tool_call',
  receivedAt: Date.now() - 1000,
  data: {
    sessionId: 'sess_test',
    payload: {
      toolName: 'Bash',
      status: 'error',
    },
  },
}

const NORMAL_EVENT = {
  id: 'evt-2',
  type: 'tool_call',
  receivedAt: Date.now() - 2000,
  data: {
    sessionId: 'sess_test',
    payload: {
      toolName: 'Read',
      status: 'success',
    },
  },
}

describe('LiveFeed — Sprint 52B features', () => {
  afterEach(() => vi.restoreAllMocks())

  it('T52B-7: error tool_call event renders with live-event-error testid', () => {
    render(
      <LiveFeed
        events={[ERROR_EVENT as Parameters<typeof LiveFeed>[0]['events'][0]]}
        sessionId="sess_test"
      />,
      { wrapper: SimpleWrapper },
    )
    expect(screen.getByTestId('live-event-error')).toBeInTheDocument()
  })

  it('T52B-7: error event shows ✕ prefix in text', () => {
    render(
      <LiveFeed
        events={[ERROR_EVENT as Parameters<typeof LiveFeed>[0]['events'][0]]}
        sessionId="sess_test"
      />,
      { wrapper: SimpleWrapper },
    )
    const errEvent = screen.getByTestId('live-event-error')
    expect(errEvent.textContent).toContain('✕')
  })

  it('T52B-7: non-error tool_call event does NOT get live-event-error testid', () => {
    render(
      <LiveFeed
        events={[NORMAL_EVENT as Parameters<typeof LiveFeed>[0]['events'][0]]}
        sessionId="sess_test"
      />,
      { wrapper: SimpleWrapper },
    )
    expect(screen.queryByTestId('live-event-error')).toBeNull()
  })

  it('T52B-8: auto-scroll toggle button is rendered', () => {
    render(<LiveFeed events={[]} sessionId="sess_test" />, { wrapper: SimpleWrapper })
    expect(screen.getByTestId('live-feed-autoscroll-toggle')).toBeInTheDocument()
  })

  it('T52B-8: auto-scroll toggle starts ON', () => {
    render(<LiveFeed events={[]} sessionId="sess_test" />, { wrapper: SimpleWrapper })
    const toggle = screen.getByTestId('live-feed-autoscroll-toggle')
    // Default ON state
    expect(toggle.textContent).toContain('Auto')
  })

  it('T52B-8: clicking auto-scroll toggle switches state', async () => {
    render(<LiveFeed events={[]} sessionId="sess_test" />, { wrapper: SimpleWrapper })
    const toggle = screen.getByTestId('live-feed-autoscroll-toggle')
    await userEvent.click(toggle)
    // Now locked
    expect(toggle.textContent).toContain('Locked')
  })

  it('T52B-9: clicking event row expands JSON details', async () => {
    const { fireEvent } = await import('@testing-library/react')
    render(
      <LiveFeed
        events={[NORMAL_EVENT as Parameters<typeof LiveFeed>[0]['events'][0]]}
        sessionId="sess_test"
      />,
      { wrapper: SimpleWrapper },
    )
    // No expanded section initially
    expect(screen.queryByTestId('live-event-expanded')).toBeNull()
    // Click the event row
    act(() => {
      fireEvent.click(screen.getByTestId('feed-event-0'))
    })
    await waitFor(() => {
      expect(screen.getByTestId('live-event-expanded')).toBeInTheDocument()
    })
  })

  it('T52B-9: clicking expanded event row collapses it', async () => {
    const { fireEvent } = await import('@testing-library/react')
    render(
      <LiveFeed
        events={[NORMAL_EVENT as Parameters<typeof LiveFeed>[0]['events'][0]]}
        sessionId="sess_test"
      />,
      { wrapper: SimpleWrapper },
    )
    // Expand
    act(() => {
      fireEvent.click(screen.getByTestId('feed-event-0'))
    })
    await waitFor(() => {
      expect(screen.getByTestId('live-event-expanded')).toBeInTheDocument()
    })
    // Collapse
    act(() => {
      fireEvent.click(screen.getByTestId('feed-event-0'))
    })
    await waitFor(() => {
      expect(screen.queryByTestId('live-event-expanded')).toBeNull()
    })
  })
})

// ─── Sprint 52B — LiveFeed enhancements (T52B-7..9) ──────────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T52B-7 (error styling), T52B-8 (auto-scroll
// toggle), T52B-9 (event expand/collapse).

describe('LiveFeed — Sprint 52B enhancements', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('LiveFeed: error events have red left border + ✕ prefix')
  // Acceptance: event with type='tool_call' AND data.status='error' renders with
  //   data-testid="live-event-error" + visible ✕ prefix character
  //   background: var(--err-soft), left border: 3px solid var(--err)

  it.todo('LiveFeed: auto-scroll toggle is ON by default')
  // Acceptance: data-testid="live-feed-autoscroll-toggle" renders with aria-pressed="true"
  //   on initial mount (auto-scroll enabled by default)

  it.todo('LiveFeed: when toggle OFF, no auto-scroll on new events')
  // Acceptance: after clicking toggle (aria-pressed changes to "false"),
  //   adding new events to props does not trigger scroll-to-bottom
  //   Verify: scrollIntoView / scrollTop not called when toggle is OFF

  it.todo('LiveFeed: click event row expands JSON details')
  // Acceptance: clicking a feed event row shows data-testid="live-event-expanded"
  //   containing the event payload as formatted JSON in a <pre> or monospace block
  //   (not visible before click, visible after)

  it.todo('LiveFeed: only one event expanded at a time')
  // Acceptance: clicking event B while event A is expanded collapses A and expands B
  //   Only one data-testid="live-event-expanded" visible at any time
})

// ─── Sprint 61D — ActiveToolPanel (T61D-1..5) ─────────────────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T61D-1..5.
// ActiveToolPanel is a new component surfacing the current tool call in progress
// within the SessionLive detail view. Shows live input/output as the tool runs.

describe('ActiveToolPanel — Sprint 61D (T61D-1..5)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('ActiveToolPanel renders when active tool present')
  // Acceptance: when useSSE events include a tool_call with status='running' or pending,
  //   data-testid="active-tool-panel" renders in the SessionLive view
  // (replaces or augments existing ActiveToolIndicator)

  it.todo('ActiveToolPanel shows tool name + running duration')
  // Acceptance: panel shows tool name (e.g. "Bash") and elapsed time
  //   data-testid="active-tool-name" + data-testid="active-tool-elapsed"
  //   Elapsed updates via live timer (use vi.useFakeTimers)

  it.todo('ActiveToolPanel shows INPUT JSON pretty-printed')
  // Acceptance: tool call input is displayed as formatted JSON
  //   data-testid="active-tool-input" shows { "command": "ls -la" } pretty-printed
  //   Truncated if > N chars with "Show more" link

  it.todo('ActiveToolPanel shows OUTPUT preview')
  // Acceptance: when tool call has partial/complete output,
  //   data-testid="active-tool-output" shows first N chars of output text
  //   If no output yet: shows "Waiting for output..." or nothing

  it.todo('ActiveToolPanel renders nothing when no active tool')
  // Acceptance: when no tool_call SSE events pending,
  //   data-testid="active-tool-panel" is NOT in DOM (null render)
  // Verify: queryByTestId returns null
})
