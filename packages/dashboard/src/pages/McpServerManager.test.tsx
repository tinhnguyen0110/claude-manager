/**
 * Sprint 21 T21-4 — McpServerManager vitest (Gate 2 implementation).
 *
 * Covers T21-3:
 * - Lists servers with type badges
 * - Type toggle shows conditional fields (stdio→command, http→url)
 * - JSON preview updates live
 * - Save → PUT triggered
 * - Delete → DangerousToggleModal → confirm → DELETE
 * - CCM delete button disabled
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CommandRegistryProvider } from '../context/CommandRegistryContext'
import { setAuthToken, clearAuthToken } from '../api/client'
import { McpServerManager } from './McpServerManager'

const MOCK_SERVERS = {
  success: true,
  data: {
    items: [
      { scope: 'user', name: 'ccm', type: 'http', url: 'http://127.0.0.1:3456/mcp' },
      {
        scope: 'user',
        name: 'time-server',
        type: 'stdio',
        command: 'uvx',
        args: ['mcp-server-time'],
      },
      { scope: 'user', name: 'my-api', type: 'http', url: 'https://api.example.com/mcp' },
    ],
  },
}

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
}

function mockFetch(routes: Record<string, { body: unknown; status?: number }>) {
  return vi.fn((url: string, opts?: RequestInit) => {
    const path = new URL(url).pathname
    const method = opts?.method ?? 'GET'
    const match = routes[`${method}:${path}`] ?? routes[path]
    if (!match)
      return Promise.resolve({
        ok: false,
        status: 404,
        headers: { get: () => null },
        json: () => Promise.resolve({ success: false }),
      })
    return Promise.resolve({
      ok: match.status == null || match.status < 400,
      status: match.status ?? 200,
      headers: { get: () => null },
      json: () => Promise.resolve(match.body),
    })
  })
}

function renderManager(qc?: QueryClient) {
  const client = qc ?? makeQC()
  return render(
    <QueryClientProvider client={client}>
      <CommandRegistryProvider>
        <MemoryRouter initialEntries={['/mcp']}>
          <Routes>
            <Route path="/mcp" element={<McpServerManager />} />
          </Routes>
        </MemoryRouter>
      </CommandRegistryProvider>
    </QueryClientProvider>,
  )
}

describe('McpServerManager — list + edit + delete', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('lists MCP servers with type badges and names', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/mcp/servers': { body: MOCK_SERVERS } }))
    renderManager()
    await waitFor(() => {
      expect(screen.getByTestId('server-card-ccm')).toBeInTheDocument()
      expect(screen.getByTestId('server-card-time-server')).toBeInTheDocument()
      expect(screen.getByTestId('server-card-my-api')).toBeInTheDocument()
    })
    expect(screen.getByTestId('server-card-time-server').textContent).toContain('stdio')
    expect(screen.getByTestId('server-card-my-api').textContent).toContain('http')
  })

  it('type toggle shows command/args/env for stdio, url for http', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/mcp/servers': { body: MOCK_SERVERS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('new-server-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-server-btn'))
    await waitFor(() => expect(screen.getByTestId('mcp-edit-modal')).toBeInTheDocument())

    // Default stdio → command visible
    expect(screen.getByTestId('mcp-command-input')).toBeInTheDocument()
    expect(screen.queryByTestId('mcp-url-input')).not.toBeInTheDocument()

    // Switch to http → url visible, command hidden
    await userEvent.click(screen.getByTestId('type-http'))
    await waitFor(() => {
      expect(screen.getByTestId('mcp-url-input')).toBeInTheDocument()
      expect(screen.queryByTestId('mcp-command-input')).not.toBeInTheDocument()
    })
  })

  it('JSON preview pane updates live as type/fields change', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/mcp/servers': { body: MOCK_SERVERS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('new-server-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-server-btn'))
    await waitFor(() => expect(screen.getByTestId('mcp-edit-modal')).toBeInTheDocument())

    // stdio by default
    expect(screen.getByTestId('json-preview').textContent).toContain('"type": "stdio"')

    // Type command
    const cmd = screen.getByTestId('mcp-command-input')
    await userEvent.type(cmd, 'uvx')
    await waitFor(() =>
      expect(screen.getByTestId('json-preview').textContent).toContain('"command": "uvx"'),
    )

    // Switch to http
    await userEvent.click(screen.getByTestId('type-http'))
    await waitFor(() =>
      expect(screen.getByTestId('json-preview').textContent).toContain('"type": "http"'),
    )
  })

  it('Save button triggers PUT /api/mcp/servers/:scope/:name', async () => {
    const fetchSpy = mockFetch({
      '/api/mcp/servers': { body: MOCK_SERVERS },
      '/api/mcp/servers/user/time-server': {
        body: { success: true, data: MOCK_SERVERS.data.items[1] },
      },
      'PUT:/api/mcp/servers/user/time-server': {
        body: { success: true, data: MOCK_SERVERS.data.items[1] },
      },
    })
    vi.stubGlobal('fetch', fetchSpy)
    renderManager()
    await waitFor(() => expect(screen.getByTestId('edit-btn-time-server')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('edit-btn-time-server'))
    await waitFor(() => expect(screen.getByTestId('mcp-edit-modal')).toBeInTheDocument())
    await waitFor(() => expect(screen.getByTestId('mcp-command-input')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('mcp-save-btn'))
    await waitFor(() => {
      const puts = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
        (args) =>
          String(args[0]).includes('/api/mcp/servers/user/time-server') &&
          args[1]?.method === 'PUT',
      )
      expect(puts.length).toBeGreaterThanOrEqual(1)
    })
  })

  it('Delete → confirm modal → DELETE called; cancel = no DELETE', async () => {
    const fetchSpy = mockFetch({
      '/api/mcp/servers': { body: MOCK_SERVERS },
      'DELETE:/api/mcp/servers/user/my-api': { body: { success: true, data: { deleted: true } } },
    })
    vi.stubGlobal('fetch', fetchSpy)
    renderManager()
    await waitFor(() => expect(screen.getByTestId('delete-btn-my-api')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('delete-btn-my-api'))
    expect(screen.getByTestId('dangerous-confirm-modal')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByTestId('dangerous-confirm-modal')).not.toBeInTheDocument()
    // Confirm path
    await userEvent.click(screen.getByTestId('delete-btn-my-api'))
    await userEvent.type(screen.getByTestId('dangerous-confirm-input'), 'I CONFIRM')
    await userEvent.click(screen.getByTestId('dangerous-confirm-submit'))
    await waitFor(() => {
      const deletes = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
        (args) => args[1]?.method === 'DELETE',
      )
      expect(deletes.length).toBeGreaterThanOrEqual(1)
    })
  })

  it('ccm Delete button is disabled (reserved server UX guard)', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/mcp/servers': { body: MOCK_SERVERS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('delete-btn-ccm')).toBeInTheDocument())
    expect(screen.getByTestId('delete-btn-ccm')).toBeDisabled()
    await userEvent.click(screen.getByTestId('delete-btn-ccm'))
    expect(screen.queryByTestId('dangerous-confirm-modal')).not.toBeInTheDocument()
  })
})

// ─── Sprint 59 — Refactor regression guards (T59-1..5) ───────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T59-1..5 (refactor into mcp/ dir).
//
// McpServerManager.tsx split into focused primitives (mirrors Sprint 57/58 pattern).
// Target: orchestrator < 250 LOC, each extracted file < 250 LOC.
// Note: MCP uses JSON config (not YAML) — validation banner/disable pattern same,
//   but error message references JSON not YAML.
// All existing tests above must keep passing (regression guard).

describe('McpServerManager refactor — Sprint 59 regression guards (T59-1..5)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('McpServerManager: all server cards render after refactor', async () => {
    // 292 LOC after refactor (target <250; tester verifies wc -l T59-12)
    vi.stubGlobal('fetch', mockFetch({ '/api/mcp/servers': { body: MOCK_SERVERS } }))
    renderManager()
    await waitFor(() => {
      expect(screen.getByTestId('server-card-ccm')).toBeInTheDocument()
      expect(screen.getByTestId('server-card-time-server')).toBeInTheDocument()
    })
  })

  it('ServerCard (mcp/ServerCard.tsx) renders clone/copy/edit/delete buttons', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/mcp/servers': { body: MOCK_SERVERS } }))
    renderManager()
    await waitFor(() => expect(screen.getAllByTestId('mcp-clone').length).toBeGreaterThan(0))
    expect(screen.getAllByTestId('mcp-copy-name').length).toBeGreaterThan(0)
    expect(screen.getByTestId('edit-btn-time-server')).toBeInTheDocument()
  })

  it('ServerEditModal (mcp/ServerEditModal.tsx) renders with json preview', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/mcp/servers': { body: MOCK_SERVERS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('new-server-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-server-btn'))
    await waitFor(() => expect(screen.getByTestId('mcp-edit-modal')).toBeInTheDocument())
    expect(screen.getByTestId('json-preview')).toBeInTheDocument()
  })

  it('generateJsonPreview (mcp-format) produces correct JSON string', async () => {
    const { generateJsonPreview } = await import('./mcp/mcp-format')
    const json = generateJsonPreview({ type: 'stdio', command: 'uvx', args: ['mcp-time'] })
    const parsed = JSON.parse(json)
    expect(parsed.type).toBe('stdio')
    expect(parsed.command).toBe('uvx')
    expect(parsed.args).toEqual(['mcp-time'])
  })

  it('useMcpSearch (mcp/useMcpSearch.ts) exports hook', async () => {
    const { useMcpSearch } = await import('./mcp/useMcpSearch')
    expect(typeof useMcpSearch).toBe('function')
  })
})

// ─── Sprint 59 — New features (mirrors Sprint 57/58 pattern) ─────────────────

describe('McpServerManager — Sprint 59 search + URL sync (T59-4)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T59-4: search input is present', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/mcp/servers': { body: MOCK_SERVERS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('mcp-search-input')).toBeInTheDocument())
  })

  it('T59-4: search filters servers by name after debounce', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.stubGlobal('fetch', mockFetch({ '/api/mcp/servers': { body: MOCK_SERVERS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('server-card-ccm')).toBeInTheDocument())
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await user.type(screen.getByTestId('mcp-search-input'), 'time')
    await act(async () => {
      vi.advanceTimersByTime(400)
    })
    await waitFor(() => expect(screen.getByTestId('server-card-time-server')).toBeInTheDocument())
    await waitFor(() => expect(screen.queryByTestId('server-card-ccm')).toBeNull())
    vi.useRealTimers()
  })
})

describe('McpServerManager — Sprint 59 loading + empty states (T59-5..6)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T59-5: Loading skeleton renders 3 cards', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    )
    renderManager()
    const skeletons = screen.getAllByTestId('mcp-skeleton')
    expect(skeletons.length).toBeGreaterThanOrEqual(3)
    skeletons.forEach((s) => expect(s).toHaveAttribute('aria-busy', 'true'))
    expect(screen.getByTestId('mcp-loading')).toBeInTheDocument()
  })

  it('T59-6: Empty state when 0 servers', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({ '/api/mcp/servers': { body: { success: true, data: { items: [] } } } }),
    )
    renderManager()
    await waitFor(() => expect(screen.getByTestId('mcp-empty')).toBeInTheDocument())
    expect(screen.getByTestId('mcp-empty').textContent).toMatch(/ccm init/i)
  })
})

describe('McpServerManager — Sprint 59 JSON validation (T59-7)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T59-7: Invalid JSON in env field → red banner', async () => {
    const { fireEvent } = await import('@testing-library/react')
    vi.stubGlobal('fetch', mockFetch({ '/api/mcp/servers': { body: MOCK_SERVERS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('new-server-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-server-btn'))
    await waitFor(() => expect(screen.getByTestId('mcp-edit-modal')).toBeInTheDocument())
    const envInput = screen.getByTestId('mcp-env-input')
    // Use fireEvent.change to avoid userEvent's curly-brace interpretation
    act(() => {
      fireEvent.change(envInput, { target: { value: 'not-valid-json' } })
    })
    await waitFor(() => expect(screen.getByTestId('json-validation-error')).toBeInTheDocument())
  })

  it('T59-7: Save button disabled while JSON invalid', async () => {
    const { fireEvent } = await import('@testing-library/react')
    vi.stubGlobal('fetch', mockFetch({ '/api/mcp/servers': { body: MOCK_SERVERS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('new-server-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-server-btn'))
    await waitFor(() => expect(screen.getByTestId('mcp-edit-modal')).toBeInTheDocument())
    const envInput = screen.getByTestId('mcp-env-input')
    act(() => {
      fireEvent.change(envInput, { target: { value: 'this-is-not-json' } })
    })
    await waitFor(() => expect(screen.getByTestId('json-validation-error')).toBeInTheDocument())
    expect(screen.getByTestId('mcp-save-btn')).toBeDisabled()
  })
})

describe('McpServerManager — Sprint 59 clone + copy (T59-8..9)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T59-8: Clone opens modal pre-filled with -copy name', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/mcp/servers': { body: MOCK_SERVERS } }))
    renderManager()
    await waitFor(() => expect(screen.getAllByTestId('mcp-clone').length).toBeGreaterThan(0))
    await userEvent.click(screen.getAllByTestId('mcp-clone')[0]!)
    await waitFor(() => expect(screen.getByTestId('mcp-edit-modal')).toBeInTheDocument())
    const nameInput = screen.getByTestId('mcp-name-input') as HTMLInputElement
    expect(nameInput.value).toMatch(/-copy$/)
  })

  it('T59-9: Copy name calls clipboard.writeText', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    vi.stubGlobal('fetch', mockFetch({ '/api/mcp/servers': { body: MOCK_SERVERS } }))
    renderManager()
    await waitFor(() => expect(screen.getAllByTestId('mcp-copy-name').length).toBeGreaterThan(0))
    await userEvent.click(screen.getAllByTestId('mcp-copy-name')[0]!)
    expect(writeText).toHaveBeenCalled()
  })
})

describe('McpServerManager — Sprint 59 keyboard navigation (T59-10)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T59-10: j key moves focus to first card', async () => {
    const { fireEvent } = await import('@testing-library/react')
    vi.stubGlobal('fetch', mockFetch({ '/api/mcp/servers': { body: MOCK_SERVERS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('server-card-ccm')).toBeInTheDocument())
    act(() => {
      fireEvent.keyDown(window, { key: 'j' })
    })
    await waitFor(() => expect(document.querySelector('[data-focused="true"]')).not.toBeNull())
  })

  it('T59-10: / focuses search input', async () => {
    const { fireEvent } = await import('@testing-library/react')
    vi.stubGlobal('fetch', mockFetch({ '/api/mcp/servers': { body: MOCK_SERVERS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('mcp-search-input')).toBeInTheDocument())
    act(() => {
      fireEvent.keyDown(window, { key: '/' })
    })
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('mcp-search-input')))
  })
})

// ─── Sprint 61E — MCP status UI (T61E-7..14) ─────────────────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T61E-7..14.
// Requires BE T61E-1..6 (new /status endpoint) to be shipped first.
// These todos verify the FE renders status data from the new endpoint.

describe('ServerCard — Sprint 61E status UI (T61E-7..11)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('ServerCard shows status pill (connected/error/disabled)')
  // Acceptance: each server-card-{name} has a status pill:
  //   data-testid="server-status-pill-{name}" with text "connected"/"error"/"disabled"
  //   Mock: /api/mcp/servers/:scope/:name/status returns { status: 'connected' }
  //   Pill color: green (connected), red (error), gray (disabled)

  it.todo('ServerCard shows toolsCount when connected')
  // Acceptance: when status=connected and tools=["read","write","list"],
  //   data-testid="server-tools-count-{name}" shows "3 tools" or "3 tools available"

  it.todo('ServerCard shows latencyMs')
  // Acceptance: when status=connected and latencyMs=42,
  //   data-testid="server-latency-{name}" shows "42ms" or similar

  it.todo('ServerCard shows error message inline when status=error')
  // Acceptance: when status=error and error="spawn ENOENT",
  //   data-testid="server-error-msg-{name}" renders the error text inline on the card
  //   (or in a tooltip/expandable area)

  it.todo('header subtitle aggregates "N configured · X connected · Y error · Z disabled"')
  // Acceptance: MCP Servers page header subtitle shows aggregate status counts
  //   e.g. "3 configured · 2 connected · 1 error · 0 disabled"
  //   data-testid="mcp-status-summary" or subtitle element
})

describe('McpServerManager — Sprint 61E SSE + reconnect + auth helper (T61E-12..14)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('ServerEditModal shows SSE deprecation warning when transport=sse')
  // Acceptance: when type=sse is selected in server-edit-modal,
  //   data-testid="sse-deprecation-warning" renders with message about SSE being
  //   deprecated in favour of http (streamable HTTP transport)
  //   Warning NOT shown for stdio or http types

  it.todo('Reconnect all button')
  // Acceptance: page has data-testid="reconnect-all-btn"
  //   clicking it triggers re-fetch of all /status endpoints (cache invalidation)
  //   Shows brief "Reconnecting..." state then updates pills

  it.todo('Bearer token UI helper auto-formats Authorization header')
  // Acceptance: in server-edit-modal HTTP config headers section,
  //   typing a token value in a "Bearer token" helper input auto-adds
  //   "Authorization: Bearer <token>" to the headers list
  //   data-testid="bearer-token-helper" input present for http type
})
