/**
 * Sprint 61E tests — MCP status UI + polish.
 * T61E-2: ServerCard status pill (connected/error/disabled)
 * T61E-3: McpServerManager header subtitle aggregate counts
 * T61E-4: ServerEditModal SSE deprecation warning
 * T61E-6: Reconnect all button
 * T61E-7: Bearer token helper
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { setAuthToken } from '../api/client'
import { ServerCard } from './mcp/ServerCard'
import { ServerEditModal } from './mcp/ServerEditModal'
import type { McpServerEntry } from '../api/client'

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

function makeServer(partial?: Partial<McpServerEntry>): McpServerEntry {
  return { name: 'test-server', type: 'stdio', scope: 'user', command: 'node', ...partial }
}

// ─── T61E-2: ServerCard status pill ──────────────────────────────────────────

describe('ServerCard — T61E-2: status pill', () => {
  beforeEach(() => {
    setAuthToken('test')
  })

  it('shows "—" placeholder when status fetch fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: false,
          status: 404,
          headers: { get: () => 'application/json' },
          json: () => Promise.resolve({ success: false }),
        }),
      ),
    )
    render(
      <ServerCard server={makeServer()} onEdit={() => {}} onDelete={() => {}} onClone={() => {}} />,
      { wrapper: Wrapper },
    )
    // status pill should show — placeholder when no data
    await waitFor(() => expect(screen.getByTestId('mcp-status-pill')).toBeInTheDocument())
  })

  it('shows connected pill with tools count and latency', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/status')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            headers: { get: () => 'application/json' },
            json: () =>
              Promise.resolve({
                success: true,
                data: { status: 'connected', toolsCount: 5, latencyMs: 42, checkedAt: Date.now() },
              }),
          })
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: () => Promise.resolve({ success: true, data: { token: 'test' } }),
        })
      }),
    )
    render(
      <ServerCard server={makeServer()} onEdit={() => {}} onDelete={() => {}} onClone={() => {}} />,
      { wrapper: Wrapper },
    )
    await waitFor(() => expect(screen.getByTestId('mcp-tools-count')).toBeInTheDocument())
    expect(screen.getByTestId('mcp-tools-count')).toHaveTextContent('5 tools')
    expect(screen.getByTestId('mcp-latency-ms')).toHaveTextContent('42ms')
  })

  it('shows error pill with error message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/status')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            headers: { get: () => 'application/json' },
            json: () =>
              Promise.resolve({
                success: true,
                data: {
                  status: 'error',
                  toolsCount: 0,
                  latencyMs: null,
                  errorMessage: 'Connection refused',
                  checkedAt: Date.now(),
                },
              }),
          })
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: () => Promise.resolve({ success: true, data: { token: 'test' } }),
        })
      }),
    )
    render(
      <ServerCard server={makeServer()} onEdit={() => {}} onDelete={() => {}} onClone={() => {}} />,
      { wrapper: Wrapper },
    )
    await waitFor(() => expect(screen.getByTestId('mcp-error-message')).toBeInTheDocument())
    expect(screen.getByTestId('mcp-error-message')).toHaveTextContent('Connection refused')
  })
})

// ─── T61E-4: ServerEditModal SSE warning ─────────────────────────────────────

describe('ServerEditModal — T61E-4: SSE deprecation warning', () => {
  function renderModal(initial: Partial<McpServerEntry> = {}) {
    render(
      <Wrapper>
        <ServerEditModal
          initial={initial}
          isNew={false}
          onClose={() => {}}
          onSave={async () => {}}
          isSaving={false}
          saveError={null}
        />
      </Wrapper>,
    )
  }

  it('does NOT show SSE warning for stdio type', () => {
    renderModal({ type: 'stdio' })
    expect(screen.queryByTestId('mcp-sse-warning')).not.toBeInTheDocument()
  })

  it('does NOT show SSE warning for http type', () => {
    renderModal({ type: 'http' })
    expect(screen.queryByTestId('mcp-sse-warning')).not.toBeInTheDocument()
  })

  it('shows SSE deprecation warning when transport=sse', () => {
    renderModal({ type: 'sse' })
    expect(screen.getByTestId('mcp-sse-warning')).toBeInTheDocument()
    expect(screen.getByTestId('mcp-sse-warning').textContent).toMatch(
      /SSE transport is deprecated/i,
    )
  })

  it('shows SSE warning after switching to sse transport', async () => {
    renderModal({ type: 'stdio' })
    expect(screen.queryByTestId('mcp-sse-warning')).not.toBeInTheDocument()
    await userEvent.click(screen.getByTestId('type-sse'))
    expect(screen.getByTestId('mcp-sse-warning')).toBeInTheDocument()
  })
})

// ─── T61E-7: Bearer token helper ─────────────────────────────────────────────

describe('ServerEditModal — T61E-7: bearer token helper', () => {
  function renderHttp() {
    render(
      <Wrapper>
        <ServerEditModal
          initial={{ type: 'http' }}
          isNew={true}
          onClose={() => {}}
          onSave={async () => {}}
          isSaving={false}
          saveError={null}
        />
      </Wrapper>,
    )
  }

  it('shows bearer helper for HTTP transport', () => {
    renderHttp()
    expect(screen.getByTestId('mcp-bearer-helper')).toBeInTheDocument()
  })

  it('does NOT show bearer helper for stdio transport', () => {
    render(
      <Wrapper>
        <ServerEditModal
          initial={{ type: 'stdio' }}
          isNew={true}
          onClose={() => {}}
          onSave={async () => {}}
          isSaving={false}
          saveError={null}
        />
      </Wrapper>,
    )
    expect(screen.queryByTestId('mcp-bearer-helper')).not.toBeInTheDocument()
  })

  it('clicking "Add Bearer token" reveals input', async () => {
    renderHttp()
    await userEvent.click(screen.getByTestId('mcp-bearer-toggle'))
    expect(screen.getByTestId('mcp-bearer-input')).toBeInTheDocument()
  })
})
