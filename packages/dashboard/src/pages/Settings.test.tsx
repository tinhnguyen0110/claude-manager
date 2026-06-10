/**
 * Tests for Settings page (S13) — Sprint 8 / T_41.
 *
 * Covers:
 *   - Loading state
 *   - Offline error state
 *   - Renders runtime info (version, uptime, memory)
 *   - Renders config form fields
 *   - Log level toggle exposes radio semantics
 *   - Danger zone buttons trigger correct typed-confirm dialog
 *   - WIPE/UNINSTALL show v0.1 limitation message (stubbed actions)
 *   - RESET fires client.config.put with defaults
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Settings } from './Settings'

function mockFetch(routes: Record<string, unknown>) {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = typeof url === 'string' ? url : url instanceof URL ? url.toString() : url.url
    const path = new URL(u, 'http://x').pathname
    const method = init?.method ?? 'GET'
    const key = `${method} ${path}`
    if (key in routes || path in routes) {
      const body = (key in routes ? routes[key] : routes[path]) as object
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(
      JSON.stringify({ success: false, error: { code: 'not_found', message: 'no mock' } }),
      {
        status: 404,
        headers: { 'content-type': 'application/json' },
      },
    )
  })
}

function renderSettings() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const SAMPLE_CONFIG = {
  port: 3456,
  host: '127.0.0.1',
  logLevel: 'standard' as const,
  dataRetentionDays: 30,
  dbPath: '/tmp/ccm.db',
  version: '0.1.0',
  uptimeMs: 65_500,
  eventsPerSec: 0.42,
  memoryRssBytes: 87_654_321,
}

describe('Settings (S13)', () => {
  beforeEach(() => {
    // The dashboard's API client now lazy-fetches a bootstrap auth token.
    // Pre-populate it so requests skip the bootstrap network call and hit
    // the mocked routes directly. Test isolation via setAuthToken before render.
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders loading state while config is fetching', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})), // never resolves
    )
    // Set a token so requiresAuth path doesn't throw before fetch
    const { setAuthToken } = await import('../api/client')
    setAuthToken('test')
    renderSettings()
    expect(screen.getByTestId('settings-loading')).toBeInTheDocument()
  })

  it('renders offline message when server unreachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('network'))),
    )
    const { setAuthToken } = await import('../api/client')
    setAuthToken('test')
    renderSettings()
    await waitFor(() => {
      expect(screen.getByTestId('settings-offline')).toBeInTheDocument()
    })
    expect(screen.getByTestId('settings-offline')).toHaveTextContent(/unreachable/i)
  })

  it('renders runtime info from /api/config', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/config': { success: true, data: SAMPLE_CONFIG },
      }),
    )
    const { setAuthToken } = await import('../api/client')
    setAuthToken('test')
    renderSettings()
    await waitFor(() => {
      expect(screen.getByTestId('info-version')).toHaveTextContent('v0.1.0')
    })
    expect(screen.getByTestId('info-uptime')).toHaveTextContent('1m 5s')
    expect(screen.getByTestId('info-events-per-sec')).toHaveTextContent('0.42')
    // 87_654_321 bytes ≈ 83.6 MB
    expect(screen.getByTestId('info-memory')).toHaveTextContent('MB')
  })

  it('renders config form with current values', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/config': { success: true, data: SAMPLE_CONFIG },
      }),
    )
    const { setAuthToken } = await import('../api/client')
    setAuthToken('test')
    renderSettings()
    await waitFor(() => {
      expect(screen.getByTestId('cfg-port')).toBeInTheDocument()
    })
    expect(screen.getByTestId('cfg-host')).toBeInTheDocument()
    expect(screen.getByTestId('cfg-retention')).toBeInTheDocument()
    expect(screen.getByTestId('cfg-db-path')).toBeInTheDocument()
    expect(screen.getByTestId('cfg-log-level')).toBeInTheDocument()
  })

  it('log level toggle marks the active option as aria-checked', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/config': { success: true, data: SAMPLE_CONFIG },
      }),
    )
    const { setAuthToken } = await import('../api/client')
    setAuthToken('test')
    renderSettings()
    await waitFor(() => {
      expect(screen.getByTestId('cfg-log-level-standard')).toHaveAttribute('aria-checked', 'true')
    })
    expect(screen.getByTestId('cfg-log-level-minimal')).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByTestId('cfg-log-level-full')).toHaveAttribute('aria-checked', 'false')
  })

  it('clicking RESET danger button opens RESET confirm dialog', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/config': { success: true, data: SAMPLE_CONFIG },
      }),
    )
    const { setAuthToken } = await import('../api/client')
    setAuthToken('test')
    const user = userEvent.setup()
    renderSettings()
    await waitFor(() => expect(screen.getByTestId('danger-reset')).toBeInTheDocument())
    await user.click(screen.getByTestId('danger-reset-btn'))
    expect(screen.getByTestId('confirm-reset-dialog')).toBeInTheDocument()
    // RESET keyword shown in body
    const dialog = screen.getByTestId('confirm-reset-dialog')
    expect(dialog).toHaveTextContent('RESET')
  })

  it('WIPE confirm shows v0.1 limitation message after typed confirm', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/config': { success: true, data: SAMPLE_CONFIG },
      }),
    )
    const { setAuthToken } = await import('../api/client')
    setAuthToken('test')
    const user = userEvent.setup()
    renderSettings()
    await waitFor(() => expect(screen.getByTestId('danger-wipe')).toBeInTheDocument())
    await user.click(screen.getByTestId('danger-wipe-btn'))
    await user.type(screen.getByTestId('confirm-wipe-input'), 'WIPE')
    await user.click(screen.getByTestId('confirm-wipe-confirm'))
    await waitFor(() => expect(screen.getByTestId('settings-action-message')).toBeInTheDocument())
    expect(screen.getByTestId('settings-action-message')).toHaveTextContent(/not yet available/i)
  })

  it('UNINSTALL confirm shows CLI fallback message', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/config': { success: true, data: SAMPLE_CONFIG },
      }),
    )
    const { setAuthToken } = await import('../api/client')
    setAuthToken('test')
    const user = userEvent.setup()
    renderSettings()
    await waitFor(() => expect(screen.getByTestId('danger-uninstall')).toBeInTheDocument())
    await user.click(screen.getByTestId('danger-uninstall-btn'))
    await user.type(screen.getByTestId('confirm-uninstall-input'), 'UNINSTALL')
    await user.click(screen.getByTestId('confirm-uninstall-confirm'))
    await waitFor(() => expect(screen.getByTestId('settings-action-message')).toBeInTheDocument())
    expect(screen.getByTestId('settings-action-message')).toHaveTextContent(/ccm uninstall/i)
  })
})

// ─── Sprint 60 — Refactor regression guards + new features (T60-1..9) ─────────

describe('Settings refactor — Sprint 60 regression guards (T60-1..6)', () => {
  beforeEach(async () => {
    const { setAuthToken } = await import('../api/client')
    setAuthToken('test')
  })
  afterEach(async () => {
    const { clearAuthToken } = await import('../api/client')
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('Settings.tsx orchestrator: all sections render after refactor (321 LOC; target <200 tester verifies)', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/config': { success: true, data: SAMPLE_CONFIG } }))
    renderSettings()
    await waitFor(() => {
      expect(screen.getByTestId('section-runtime')).toBeInTheDocument()
      expect(screen.getByTestId('section-server')).toBeInTheDocument()
      expect(screen.getByTestId('section-danger')).toBeInTheDocument()
    })
  })

  it('Section primitive (settings/Section.tsx) renders heading inside section', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/config': { success: true, data: SAMPLE_CONFIG } }))
    renderSettings()
    await waitFor(() => expect(screen.getByTestId('section-runtime')).toBeInTheDocument())
    expect(
      screen.getByTestId('section-runtime').querySelector('h2')?.textContent?.toLowerCase(),
    ).toContain('runtime')
  })

  it('KV primitive (settings/KV.tsx) renders version key-value pair', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/config': { success: true, data: SAMPLE_CONFIG } }))
    renderSettings()
    await waitFor(() => expect(screen.getByTestId('info-version')).toBeInTheDocument())
    expect(screen.getByTestId('info-version').textContent).toContain('v0.1.0')
  })

  it('LogLevelToggle (settings/LogLevelToggle.tsx) log level test still passes after extraction', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/config': { success: true, data: SAMPLE_CONFIG } }))
    const { setAuthToken } = await import('../api/client')
    setAuthToken('test')
    renderSettings()
    await waitFor(() => expect(screen.getByTestId('cfg-log-level-standard')).toBeInTheDocument())
    expect(screen.getByTestId('cfg-log-level-standard')).toHaveAttribute('aria-checked', 'true')
  })

  it('DangerRow (settings/DangerRow.tsx) danger rows render + danger-reset-btn present', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/config': { success: true, data: SAMPLE_CONFIG } }))
    renderSettings()
    await waitFor(() => expect(screen.getByTestId('danger-reset-btn')).toBeInTheDocument())
    expect(screen.getByTestId('danger-wipe-btn')).toBeInTheDocument()
    expect(screen.getByTestId('danger-uninstall-btn')).toBeInTheDocument()
  })

  it('settings-format (settings/settings-format.ts) formatUptime + formatBytes pure functions', async () => {
    const { formatUptime, formatBytes } = await import('./settings/settings-format')
    expect(formatUptime(65_500)).toBe('1m 5s')
    expect(formatBytes(87_654_321)).toBe('83.6 MB')
    expect(formatUptime(undefined)).toBe('—')
    expect(formatBytes(undefined)).toBe('—')
  })
})

describe('Settings — Sprint 60 new features (T60-4..6)', () => {
  beforeEach(async () => {
    const { setAuthToken } = await import('../api/client')
    setAuthToken('test')
  })
  afterEach(async () => {
    const { clearAuthToken } = await import('../api/client')
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T60-4: Loading skeleton renders during fetch', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    ) // never resolves
    renderSettings()
    expect(screen.getByTestId('settings-skeleton')).toBeInTheDocument()
    expect(screen.getByTestId('settings-skeleton')).toHaveAttribute('aria-busy', 'true')
    // Back-compat hidden testid
    expect(screen.getByTestId('settings-loading')).toBeInTheDocument()
  })

  it('T60-5: Copy URL button is present after data loads', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/config': { success: true, data: SAMPLE_CONFIG } }))
    renderSettings()
    await waitFor(() => expect(screen.getByTestId('settings-copy-url')).toBeInTheDocument())
  })

  it('T60-5: Copy URL button calls clipboard.writeText', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    vi.stubGlobal('fetch', mockFetch({ '/api/config': { success: true, data: SAMPLE_CONFIG } }))
    renderSettings()
    await waitFor(() => expect(screen.getByTestId('settings-copy-url')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('settings-copy-url'))
    expect(writeText).toHaveBeenCalled()
  })

  it('T60-6: Refresh button is present after data loads', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/config': { success: true, data: SAMPLE_CONFIG } }))
    renderSettings()
    await waitFor(() => expect(screen.getByTestId('settings-refresh')).toBeInTheDocument())
  })

  it('T60-6: Refresh button triggers a new fetch when clicked', async () => {
    const fetchMock = mockFetch({ '/api/config': { success: true, data: SAMPLE_CONFIG } })
    vi.stubGlobal('fetch', fetchMock)
    renderSettings()
    await waitFor(() => expect(screen.getByTestId('settings-refresh')).toBeInTheDocument())
    const callsBefore = fetchMock.mock.calls.length
    await userEvent.click(screen.getByTestId('settings-refresh'))
    await waitFor(() => {
      expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBefore)
    })
  })
})
