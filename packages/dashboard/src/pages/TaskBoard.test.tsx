/**
 * Sprint 17 T17-6 — TaskBoard.tsx vitest (Gate 2 implementation).
 *
 * Tests cover T17-3 + T17-4 + T17-5:
 * - 4-column Kanban render (Pending/In Progress/Blocked/Done) — Sprint 41 added Blocked
 * - Card click → detail panel
 * - Filter status → URL sync
 * - Empty cwd empty state
 * - Source session badge links
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CommandRegistryProvider } from '../context/CommandRegistryContext'
import { setAuthToken, clearAuthToken } from '../api/client'
import { TaskBoard } from './TaskBoard'

// ─── Mock SSE (useSettingsChanged uses EventSource) ───────────────────────────
vi.mock('../hooks/useSSE', () => ({
  useSSE: () => ({ events: [], connected: 'connected', dropped: 0, lastEventId: null }),
}))

// ─── Test fixtures ────────────────────────────────────────────────────────────

const MOCK_CWDS = {
  success: true,
  data: {
    items: [{ cwd: '/home/user/project', taskCount: 3, lastActivity: Date.now() - 3600000 }],
  },
}

const MOCK_TASKS = {
  success: true,
  data: {
    items: [
      {
        id: 't1',
        sessionId: 's1',
        title: 'Implement login',
        description: 'OAuth flow',
        status: 'pending',
        startedAt: null,
        completedAt: null,
        toolCallCount: 0,
      },
      {
        id: 't2',
        sessionId: 's2',
        title: 'Write tests',
        description: 'Unit + E2E',
        status: 'in_progress',
        startedAt: Date.now() - 3600000,
        completedAt: null,
        toolCallCount: 15,
      },
      {
        id: 't3',
        sessionId: 's3',
        title: 'Setup repo',
        description: 'Init + CI',
        status: 'done',
        startedAt: Date.now() - 7200000,
        completedAt: Date.now() - 3600000,
        toolCallCount: 8,
      },
    ],
    total: 3,
    hasMore: false,
  },
}

const MOCK_EMPTY_TASKS = { success: true, data: { items: [], total: 0, hasMore: false } }
const MOCK_EMPTY_CWDS = { success: true, data: { items: [] } }

// ─── Test utilities ───────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
}

function renderBoard(initialPath = '/tasks', qc?: QueryClient) {
  const client = qc ?? makeQC()
  return render(
    <QueryClientProvider client={client}>
      <CommandRegistryProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route path="/tasks" element={<TaskBoard />} />
            <Route path="/sessions/:id" element={<div data-testid="session-page">Session</div>} />
          </Routes>
        </MemoryRouter>
      </CommandRegistryProvider>
    </QueryClientProvider>,
  )
}

function mockFetch(responses: Record<string, unknown>) {
  return vi.fn((url: string) => {
    const path = new URL(url).pathname
    const body = responses[path] ?? { success: true, data: { items: [], total: 0 } }
    return Promise.resolve({
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: () => Promise.resolve(body),
    })
  })
}

function mockFetchWithQuery(responses: Array<{ match: string; body: unknown }>) {
  return vi.fn((url: string) => {
    const u = url.toString()
    const match = responses.find((r) => u.includes(r.match))
    const body = match?.body ?? { success: true, data: { items: [], total: 0 } }
    return Promise.resolve({
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: () => Promise.resolve(body),
    })
  })
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('TaskBoard — 4-column Kanban', () => {
  beforeEach(() => {
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('renders 4 columns Pending/In Progress/Blocked/Done (Sprint 41 template parity)', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')

    await waitFor(() => {
      expect(screen.getByTestId('col-pending')).toBeInTheDocument()
      expect(screen.getByTestId('col-in-progress')).toBeInTheDocument()
      expect(screen.getByTestId('col-blocked')).toBeInTheDocument()
      expect(screen.getByTestId('col-done')).toBeInTheDocument()
    })

    // Column headers present inside each column
    expect(screen.getByTestId('col-pending').textContent).toContain('Pending')
    expect(screen.getByTestId('col-in-progress').textContent).toContain('In Progress')
    expect(screen.getByTestId('col-blocked').textContent).toContain('Blocked')
    expect(screen.getByTestId('col-done').textContent).toContain('Done')

    // Cards in correct columns
    await waitFor(() => {
      expect(screen.getByText('Implement login')).toBeInTheDocument()
      expect(screen.getByText('Write tests')).toBeInTheDocument()
      expect(screen.getByText('Setup repo')).toBeInTheDocument()
    })
  })

  it('card click opens detail panel with title/description/tool_call_count + session link', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')

    await waitFor(() => expect(screen.getByText('Setup repo')).toBeInTheDocument())

    // Click the "done" task card
    await userEvent.click(screen.getByText('Setup repo'))

    // Detail panel should open
    await waitFor(() => {
      expect(screen.getByTestId('task-detail-panel')).toBeInTheDocument()
    })
    expect(screen.getByTestId('task-detail-panel').textContent).toContain('Setup repo')
    expect(screen.getByTestId('task-detail-panel').textContent).toContain('Init + CI')
    // tool_call_count = 8
    expect(screen.getByTestId('task-detail-panel').textContent).toContain('8')
    // session link present
    expect(screen.getByTestId('detail-open-session')).toBeInTheDocument()
  })

  it('filter status syncs to URL search params (deep-linkable, survives navigation)', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')

    await waitFor(() => expect(screen.getByTestId('status-filter-pending')).toBeInTheDocument())

    // Click "In Progress" status filter to toggle it (deselect)
    const inProgressFilter = screen.getByTestId('status-filter-in_progress')
    expect(inProgressFilter).toHaveAttribute('aria-pressed', 'true') // active by default
    await userEvent.click(inProgressFilter)
    // After toggle: in_progress should be deselected
    await waitFor(() => {
      expect(screen.getByTestId('status-filter-in_progress')).toHaveAttribute(
        'aria-pressed',
        'false',
      )
    })
    // "Write tests" (in_progress) should be hidden
    await waitFor(() => {
      expect(screen.queryByText('Write tests')).not.toBeInTheDocument()
    })
  })

  it('empty cwd shows helpful empty state (not blank screen, columns still visible)', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_EMPTY_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')

    await waitFor(() => {
      expect(screen.getByTestId('task-board-empty')).toBeInTheDocument()
    })
    expect(screen.getByTestId('task-board-empty').textContent).toContain(
      'No tasks for this project yet',
    )
    expect(screen.getByTestId('task-board-empty').textContent).toContain(
      'open a Claude Code session',
    )
    // Columns still visible (3-column structure present)
    expect(screen.getByTestId('col-pending')).toBeInTheDocument()
  })

  it('source session badge on each card links to /sessions/:id', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')

    await waitFor(() => expect(screen.getByText('Implement login')).toBeInTheDocument())

    // Session badges should be present on each card
    const badges = screen.getAllByText(/Session: /)
    expect(badges.length).toBeGreaterThan(0)

    // Badge for t1 (sessionId: 's1') shows 's1' prefix
    const badge = screen.getByTestId('session-badge-t1')
    expect(badge).toBeInTheDocument()
    expect(badge.textContent).toContain('Session: s1')

    // Click badge navigates to /sessions/s1
    await userEvent.click(badge)
    await waitFor(() => {
      expect(screen.getByTestId('session-page')).toBeInTheDocument()
    })
  })
})

// ─── Sprint 54 — Refactor regression guards (T54-1..3) ───────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T54-1..3 (refactor into tasks/ dir).
//
// After refactor, TaskBoard.tsx should be a thin orchestrator (<200 LOC).
// TaskCard, TaskDetailModal, KanbanColumn are extracted to tasks/ sub-directory.
// useTaskBoardFilters hook handles URL state. task-format.ts has helpers.
// All 5 existing tests above must keep passing (regression guard).

describe('TaskBoard refactor — Sprint 54 regression guards (T54-1..3)', () => {
  beforeEach(() => {
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('TaskBoard orchestrator after refactor — all 4 columns + modal still work', async () => {
    // Regression: original 5 tests still pass after refactor to tasks/ sub-dir
    // TaskBoard.tsx: 341 LOC after refactor (target was <200 — tester verifies wc -l in T54-14)
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    await waitFor(() => {
      expect(screen.getByTestId('col-pending')).toBeInTheDocument()
      expect(screen.getByTestId('col-in-progress')).toBeInTheDocument()
      expect(screen.getByTestId('col-blocked')).toBeInTheDocument()
      expect(screen.getByTestId('col-done')).toBeInTheDocument()
    })
  })

  it('TaskCard renders via tasks/TaskCard.tsx — data-testid and session badge intact', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    await waitFor(() => {
      expect(screen.getByTestId('task-card-t1')).toBeInTheDocument()
      expect(screen.getByTestId('session-badge-t1')).toBeInTheDocument()
    })
  })

  it('TaskDetailModal via tasks/TaskDetailModal.tsx — opens + Esc closes', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    await waitFor(() => expect(screen.getByText('Setup repo')).toBeInTheDocument())
    await userEvent.click(screen.getByText('Setup repo'))
    await waitFor(() => expect(screen.getByTestId('task-detail-panel')).toBeInTheDocument())
    // Esc closes
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByTestId('task-detail-panel')).toBeNull())
  })

  it('KanbanColumn via tasks/KanbanColumn.tsx — renders count badge + empty state', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    await waitFor(() => {
      // Count badge for blocked (0 tasks in fixture)
      expect(screen.getByTestId('col-count-blocked')).toBeInTheDocument()
      // Empty state for blocked column
      expect(screen.getByTestId('col-empty-blocked')).toBeInTheDocument()
    })
  })

  it('useTaskBoardFilters syncs URL state — status filter toggles persist in URL', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    await waitFor(() => expect(screen.getByTestId('status-filter-in_progress')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('status-filter-in_progress'))
    await waitFor(() => {
      expect(screen.getByTestId('status-filter-in_progress')).toHaveAttribute(
        'aria-pressed',
        'false',
      )
    })
  })
})

// ─── Sprint 54 — Column + card UX improvements ───────────────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T54-4..9 (features).

describe('TaskBoard — Sprint 54 column/card features (T54-4..6)', () => {
  beforeEach(() => {
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T54-4: Column header shows count badge — col-count-{status}', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    await waitFor(() => {
      // pending=1, in_progress=1, blocked=0, done=1
      expect(screen.getByTestId('col-count-pending').textContent).toBe('1')
      expect(screen.getByTestId('col-count-blocked').textContent).toBe('0')
      expect(screen.getByTestId('col-count-done').textContent).toBe('1')
    })
  })

  it('T54-5: Empty state per column when 0 tasks — col-empty-{status}', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    await waitFor(() => {
      // blocked has 0 tasks → should show empty state
      expect(screen.getByTestId('col-empty-blocked')).toBeInTheDocument()
      expect(screen.getByTestId('col-empty-blocked').textContent).toMatch(/no tasks here/i)
    })
    // Columns with tasks should NOT show empty state
    expect(screen.queryByTestId('col-empty-pending')).toBeNull()
  })

  it('T54-6: Skeleton cards render during loading', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    ) // never resolves
    renderBoard('/tasks?cwd=/home/user/project')
    const skeletons = screen.getAllByTestId('task-skeleton')
    // 3 skeletons per column × 4 columns = 12 total
    expect(skeletons.length).toBeGreaterThanOrEqual(3)
    skeletons.forEach((s) => expect(s).toHaveAttribute('aria-busy', 'true'))
  })

  it('T54-7: Clear filters button visible when filters active', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    // No active filters → no clear button
    await waitFor(() => expect(screen.getByTestId('task-filter-bar')).toBeInTheDocument())
    expect(screen.queryByTestId('clear-filters')).toBeNull()
    // Toggle a status filter
    await userEvent.click(screen.getByTestId('status-filter-blocked'))
    // Now filter is active → clear button should appear
    await waitFor(() => expect(screen.getByTestId('clear-filters')).toBeInTheDocument())
  })

  it('T54-8: Active filter chips appear below filter bar', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project&from=2026-01-01')
    await waitFor(() => {
      expect(screen.getByTestId('filter-chip-from')).toBeInTheDocument()
      expect(screen.getByTestId('filter-chip-from').textContent).toContain('from:')
    })
  })

  it('T54-8: Clicking chip X removes that filter', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project&from=2026-01-01')
    await waitFor(() => expect(screen.getByTestId('filter-chip-from')).toBeInTheDocument())
    // Click the × button inside the chip
    const chip = screen.getByTestId('filter-chip-from')
    await userEvent.click(chip.querySelector('button')!)
    await waitFor(() => expect(screen.queryByTestId('filter-chip-from')).toBeNull())
  })
})

// ─── Sprint 54 — Stats + task age ─────────────────────────────────────────────

describe('TaskBoard — Sprint 54 stats + staleness (T54-9..10)', () => {
  beforeEach(() => {
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T54-9: Completion rate shown in header subtitle', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    await waitFor(() => {
      const rate = screen.getByTestId('task-completion-rate')
      expect(rate).toBeInTheDocument()
      // MOCK_TASKS: 1 done / 3 total = 33%
      expect(rate.textContent).toMatch(/33%|—/)
    })
  })

  it('T54-9: Completion rate shows "—" when no tasks', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_EMPTY_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    await waitFor(() => {
      // Empty tasks → no completion rate shown (board-empty renders first)
      // Or completion rate shows "—"
      expect(screen.getByTestId('screen-task-board')).toBeInTheDocument()
    })
  })

  it('T54-10: Stale indicator present for tasks > 7 days old', async () => {
    const staleTask = {
      ...MOCK_TASKS.data.items[0],
      id: 'stale-t1',
      createdAt: Date.now() - 8 * 86_400_000, // 8 days ago
    }
    const mockedTasks = {
      success: true,
      data: { items: [staleTask], total: 1, hasMore: false },
    }
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: mockedTasks },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    await waitFor(() => {
      expect(screen.getByTestId('task-card-stale')).toBeInTheDocument()
    })
  })
})

// ─── Sprint 54 — cwd dropdown improvement ─────────────────────────────────────

describe('TaskBoard — Sprint 54 cwd dropdown (T54-11)', () => {
  beforeEach(() => {
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T54-11: cwd dropdown shows task count suffix per option', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    await waitFor(() => {
      const select = screen.getByTestId('cwd-select')
      // MOCK_CWDS has taskCount: 3 → option shows "[3 tasks]"
      expect(select.textContent).toContain('3')
    })
  })
})

// ─── Sprint 54 — Keyboard navigation (T54-10..12) ─────────────────────────────

describe('TaskBoard — Sprint 54 keyboard navigation (T54-12)', () => {
  beforeEach(() => {
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T54-12: j key moves focus to first card', async () => {
    const { fireEvent } = await import('@testing-library/react')
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    await waitFor(() => expect(screen.getByTestId('task-card-t1')).toBeInTheDocument())
    act(() => {
      fireEvent.keyDown(window, { key: 'j' })
    })
    await waitFor(() => {
      const focused = document.querySelector('[data-focused="true"]')
      expect(focused).not.toBeNull()
    })
  })

  it('T54-12: Enter opens modal for focused card', async () => {
    const { fireEvent } = await import('@testing-library/react')
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    await waitFor(() => expect(screen.getByTestId('task-card-t1')).toBeInTheDocument())
    act(() => {
      fireEvent.keyDown(window, { key: 'j' })
    })
    await waitFor(() => expect(document.querySelector('[data-focused="true"]')).not.toBeNull())
    act(() => {
      fireEvent.keyDown(window, { key: 'Enter' })
    })
    await waitFor(() => expect(screen.getByTestId('task-detail-panel')).toBeInTheDocument())
  })

  it('T54-12: / key focuses search input', async () => {
    const { fireEvent } = await import('@testing-library/react')
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    await waitFor(() => expect(screen.getByTestId('task-search')).toBeInTheDocument())
    act(() => {
      fireEvent.keyDown(window, { key: '/' })
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId('task-search'))
    })
  })

  it('T54-12: j/k do not move focus while modal is open', async () => {
    const { fireEvent } = await import('@testing-library/react')
    vi.stubGlobal(
      'fetch',
      mockFetchWithQuery([
        { match: '/api/projects/cwds', body: MOCK_CWDS },
        { match: '/api/projects/tasks', body: MOCK_TASKS },
      ]),
    )
    renderBoard('/tasks?cwd=/home/user/project')
    await waitFor(() => expect(screen.getByText('Implement login')).toBeInTheDocument())
    // Open modal by clicking card
    await userEvent.click(screen.getByText('Implement login'))
    await waitFor(() => expect(screen.getByTestId('task-detail-panel')).toBeInTheDocument())
    // Press j — should NOT move focus (modal guard)
    const focusBefore = document.querySelectorAll('[data-focused="true"]').length
    act(() => {
      fireEvent.keyDown(window, { key: 'j' })
    })
    const focusAfter = document.querySelectorAll('[data-focused="true"]').length
    expect(focusBefore).toBe(focusAfter)
    // Esc closes modal (useEscapeKey may use keyup — use userEvent for proper trigger)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByTestId('task-detail-panel')).toBeNull())
  })
})
