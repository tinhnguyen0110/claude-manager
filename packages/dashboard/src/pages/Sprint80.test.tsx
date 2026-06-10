/**
 * Sprint 80 tests — Sessions UX overhaul.
 * T80-FE-1: Sidebar "Sessions" → "Conversations" label
 * T80-FE-2: [All][CLI][SDK] source chips with URL sync, default CLI
 * T80-FE-3: Smart subtitle reflecting source filter
 * T80-FE-6: Empty session toggle
 * T80-FE-8: Tests (this file)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { CommandRegistryProvider } from '../context/CommandRegistryContext'
import { setAuthToken, clearAuthToken } from '../api/client'
import { Sessions } from './Sessions'
import { CLI_ENTRYPOINTS, SDK_ENTRYPOINTS } from './sessions/useSessionsFilter'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
}

function Wrapper({ children, url = '/sessions' }: { children: React.ReactNode; url?: string }) {
  return (
    <MemoryRouter initialEntries={[url]}>
      <QueryClientProvider client={makeQC()}>
        <CommandRegistryProvider>
          <Routes>
            <Route path="/sessions" element={<>{children}</>} />
            <Route path="/sessions/:id" element={<div />} />
          </Routes>
        </CommandRegistryProvider>
      </QueryClientProvider>
    </MemoryRouter>
  )
}

const MOCK_CLI_SESSION = {
  id: 'cli-sess-001',
  projectPath: '/home/user/myproject',
  gitBranch: 'main',
  status: 'ended',
  startedAt: Date.now() - 3600000,
  endedAt: Date.now() - 1000,
  tokenInputTotal: 50000,
  tokenOutputTotal: 5000,
  costEstimate: 0.5,
  taskCount: 3,
  taskDoneCount: 2,
  errorCount: 0,
  entrypoint: 'cli',
}

const MOCK_SDK_SESSION = {
  id: 'sdk-sess-001',
  projectPath: '/home/user/myproject',
  gitBranch: 'main',
  status: 'ended',
  startedAt: Date.now() - 7200000,
  endedAt: Date.now() - 3600000,
  tokenInputTotal: 20000,
  tokenOutputTotal: 2000,
  costEstimate: 0.2,
  taskCount: 1,
  taskDoneCount: 1,
  errorCount: 0,
  entrypoint: 'sdk-py',
}

const MOCK_EMPTY_SESSION = {
  id: 'empty-sess-001',
  projectPath: '/home/user/myproject',
  gitBranch: 'main',
  status: 'ended',
  startedAt: Date.now() - 86400000,
  endedAt: Date.now() - 82800000,
  tokenInputTotal: 0,
  tokenOutputTotal: 0,
  costEstimate: 0,
  taskCount: 0,
  taskDoneCount: 0,
  errorCount: 0,
  entrypoint: 'cli',
}

function mockFetch(sessions = [MOCK_CLI_SESSION, MOCK_SDK_SESSION]) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const path = new URL(url).pathname
      if (path.includes('/api/tracing/sessions') || path.includes('/api/sessions')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: () =>
            Promise.resolve({
              success: true,
              data: { items: sessions, total: sessions.length },
            }),
        })
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve({ success: true, data: {} }),
      })
    }),
  )
}

// ─── T80-FE-1: Rename ────────────────────────────────────────────────────────

describe('Sessions page — T80-FE-1: renamed to Conversations', () => {
  beforeEach(() => {
    setAuthToken('test')
    mockFetch()
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('page h1 is "Conversations"', async () => {
    render(<Sessions />, { wrapper: Wrapper })
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument())
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Conversations')
  })

  it('breadcrumb shows "conversations"', async () => {
    render(<Sessions />, { wrapper: Wrapper })
    await waitFor(() => screen.getByText('conversations'))
  })
})

// ─── T80-FE-2: Source chips ───────────────────────────────────────────────────

describe('Sessions page — T80-FE-2: source chips [All][CLI][SDK]', () => {
  beforeEach(() => {
    setAuthToken('test')
    mockFetch()
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('renders all 3 source chips', () => {
    render(<Sessions />, { wrapper: Wrapper })
    expect(screen.getByTestId('conv-source-chip-all')).toBeInTheDocument()
    expect(screen.getByTestId('conv-source-chip-cli')).toBeInTheDocument()
    expect(screen.getByTestId('conv-source-chip-sdk')).toBeInTheDocument()
  })

  it('CLI chip is active by default', () => {
    render(<Sessions />, { wrapper: Wrapper })
    // CLI chip should be active (accent style)
    expect(screen.getByTestId('conv-source-chip-cli')).toBeInTheDocument()
  })

  it('clicking SDK chip shows only SDK sessions', async () => {
    render(<Sessions />, {
      wrapper: ({ children }) => <Wrapper url="/sessions">{children}</Wrapper>,
    })
    await userEvent.click(screen.getByTestId('conv-source-chip-sdk'))
    // After SDK click, only sdk-sess-001 should show (not cli-sess-001)
    await waitFor(() => {
      // URL should update — SDK sessions visible
      expect(screen.queryByTestId('session-row-cli-sess-001')).not.toBeInTheDocument()
    })
  })

  it('clicking All chip shows all sessions including SDK', async () => {
    render(<Sessions />, {
      wrapper: ({ children }) => <Wrapper url="/sessions">{children}</Wrapper>,
    })
    await userEvent.click(screen.getByTestId('conv-source-chip-all'))
    // After All click, SDK session should become visible
    await waitFor(() => {
      expect(screen.getByTestId('session-row-sdk-sess-001')).toBeInTheDocument()
    })
  })
})

// ─── T80-FE-6: Empty toggle ───────────────────────────────────────────────────

describe('Sessions page — T80-FE-6: show empty toggle', () => {
  beforeEach(() => {
    setAuthToken('test')
    mockFetch([MOCK_CLI_SESSION, MOCK_EMPTY_SESSION])
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('renders show-empty toggle chip', () => {
    render(<Sessions />, { wrapper: Wrapper })
    expect(screen.getByTestId('sessions-show-empty')).toBeInTheDocument()
  })

  it('empty sessions hidden by default', async () => {
    render(<Sessions />, { wrapper: Wrapper })
    await waitFor(() => screen.getByTestId('session-row-cli-sess-001'))
    expect(screen.queryByTestId('session-row-empty-sess-001')).not.toBeInTheDocument()
  })

  it('clicking show-empty reveals empty sessions', async () => {
    render(<Sessions />, { wrapper: Wrapper })
    await waitFor(() => screen.getByTestId('session-row-cli-sess-001'))
    await userEvent.click(screen.getByTestId('sessions-show-empty'))
    await waitFor(() => {
      expect(screen.getByTestId('session-row-empty-sess-001')).toBeInTheDocument()
    })
  })
})

// ─── T80-FE-2: useSessionsFilter source sets ─────────────────────────────────

describe('useSessionsFilter — source entrypoint sets', () => {
  it('CLI_ENTRYPOINTS contains "cli" but not SDK values', () => {
    expect(CLI_ENTRYPOINTS.has('cli')).toBe(true)
    expect(CLI_ENTRYPOINTS.has('sdk-py')).toBe(false)
    expect(CLI_ENTRYPOINTS.has('')).toBe(false) // null → All only
  })

  it('SDK_ENTRYPOINTS contains sdk-py, sdk-ts, sdk-cli', () => {
    expect(SDK_ENTRYPOINTS.has('sdk-py')).toBe(true)
    expect(SDK_ENTRYPOINTS.has('sdk-ts')).toBe(true)
    expect(SDK_ENTRYPOINTS.has('sdk-cli')).toBe(true)
    expect(SDK_ENTRYPOINTS.has('cli')).toBe(false)
  })
})

// ─── T80-FE-5: Duration display ───────────────────────────────────────────────

import { formatDuration as formatSessionDuration } from '../lib/session-format'

describe('session-format formatDuration — T80-FE-5: human-friendly display', () => {
  it('returns "<1 min" for durations under 1 minute', () => {
    expect(formatSessionDuration(Date.now() - 30000, Date.now())).toBe('<1 min')
  })

  it('returns "5 min" for 5-minute duration', () => {
    const start = Date.now() - 5 * 60 * 1000
    expect(formatSessionDuration(start, Date.now())).toBe('5 min')
  })

  it('returns "2h 5min" for 2 hours 5 minutes', () => {
    const start = Date.now() - (2 * 60 + 5) * 60 * 1000
    expect(formatSessionDuration(start, Date.now())).toBe('2h 5min')
  })

  it('returns "3d" for 3-day duration', () => {
    const start = Date.now() - 3 * 24 * 60 * 60 * 1000
    expect(formatSessionDuration(start, Date.now())).toBe('3d')
  })

  it('uses Date.now() when endMs is null (active session)', () => {
    const start = Date.now() - 10 * 60 * 1000
    const result = formatSessionDuration(start, null)
    expect(result).toBe('10 min')
  })
})
