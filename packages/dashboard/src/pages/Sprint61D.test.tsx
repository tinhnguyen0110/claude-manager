/**
 * Sprint 61D tests — 3 critical Branch B features.
 * T61D-1: ActiveToolPanel renders with input/output
 * T61D-2: TimelineDeviations renders rows + empty state
 * T61D-3: PlanDiff modal + diff button
 * T61D-4: Show full output expand button
 * T61D-5: Deviation kind badge
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { setAuthToken } from '../api/client'
import { ActiveToolPanel } from './session-live/ActiveToolPanel'
import { TimelineDeviations } from './timeline/TimelineDeviations'
import { PlanDiff } from './plans/PlanDiff'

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

// ─── T61D-1: ActiveToolPanel ──────────────────────────────────────────────────

describe('ActiveToolPanel — T61D-1', () => {
  it('does not render when tool is null', () => {
    render(<ActiveToolPanel tool={null} />, { wrapper: Wrapper })
    expect(screen.queryByTestId('active-tool-panel')).not.toBeInTheDocument()
  })

  it('renders panel when tool is active', () => {
    render(
      <ActiveToolPanel
        tool={{ toolName: 'Bash', startedAt: Date.now() }}
        toolInput={{ command: 'ls -la' }}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('active-tool-panel')).toBeInTheDocument()
    expect(screen.getByText('Bash')).toBeInTheDocument()
  })

  it('shows elapsed time counter', () => {
    render(<ActiveToolPanel tool={{ toolName: 'Edit', startedAt: Date.now() }} />, {
      wrapper: Wrapper,
    })
    expect(screen.getByTestId('active-tool-panel-elapsed')).toBeInTheDocument()
    expect(screen.getByTestId('active-tool-panel-elapsed').textContent).toMatch(/s running/)
  })

  it('renders toolInput as JSON in pre element', () => {
    render(
      <ActiveToolPanel
        tool={{ toolName: 'Read', startedAt: Date.now() }}
        toolInput={{ file_path: '/tmp/test.ts' }}
      />,
      { wrapper: Wrapper },
    )
    const inputEl = screen.getByTestId('active-tool-input')
    expect(inputEl.textContent).toContain('file_path')
    expect(inputEl.textContent).toContain('/tmp/test.ts')
  })

  it('shows output preview when provided', () => {
    render(
      <ActiveToolPanel
        tool={{ toolName: 'Bash', startedAt: Date.now() }}
        outputPreview="line 1\nline 2"
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('active-tool-output')).toBeInTheDocument()
  })

  it('T61D-4: shows "Show full output" when outputPreview >= 78 chars', () => {
    const longOutput = 'x'.repeat(80)
    render(
      <ActiveToolPanel
        tool={{ toolName: 'Bash', startedAt: Date.now() }}
        outputPreview={longOutput}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('active-tool-show-full')).toBeInTheDocument()
  })

  it('T61D-4: hides "Show full" when output is short', () => {
    render(
      <ActiveToolPanel tool={{ toolName: 'Bash', startedAt: Date.now() }} outputPreview="short" />,
      { wrapper: Wrapper },
    )
    expect(screen.queryByTestId('active-tool-show-full')).not.toBeInTheDocument()
  })

  it('T61D-7: shows copy input button when toolInput provided', () => {
    render(
      <ActiveToolPanel
        tool={{ toolName: 'Edit', startedAt: Date.now() }}
        toolInput={{ command: 'test' }}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('active-tool-copy-input')).toBeInTheDocument()
  })
})

// ─── T61D-2: TimelineDeviations ───────────────────────────────────────────────

describe('TimelineDeviations — T61D-2', () => {
  beforeEach(() => {
    setAuthToken('test')
  })

  it('shows "No deviations recorded" when empty', async () => {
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
    render(<TimelineDeviations sessionId="test-session" sessionStart={0} onSeekTo={() => {}} />, {
      wrapper: Wrapper,
    })
    await waitFor(() =>
      expect(screen.getByTestId('timeline-deviations')).toHaveTextContent('No deviations recorded'),
    )
  })

  it('renders deviation rows', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: () =>
            Promise.resolve({
              success: true,
              data: {
                items: [
                  {
                    id: 1,
                    sessionId: 'x',
                    eventType: 'plan_changed',
                    payload: { reason: 'scope change' },
                    createdAt: 5000,
                    byteOffset: 0,
                    sourceJsonlPath: null,
                  },
                ],
              },
            }),
        }),
      ),
    )
    render(<TimelineDeviations sessionId="test-session" sessionStart={0} onSeekTo={() => {}} />, {
      wrapper: Wrapper,
    })
    await waitFor(() => expect(screen.getByTestId('deviation-row-0')).toBeInTheDocument())
  })

  it('calls onSeekTo when deviation row clicked', async () => {
    const onSeekTo = vi.fn()
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: () =>
            Promise.resolve({
              success: true,
              data: {
                items: [
                  {
                    id: 1,
                    sessionId: 'x',
                    eventType: 'plan_changed',
                    payload: {},
                    createdAt: 10000,
                    byteOffset: 0,
                    sourceJsonlPath: null,
                  },
                ],
              },
            }),
        }),
      ),
    )
    render(<TimelineDeviations sessionId="test-session" sessionStart={0} onSeekTo={onSeekTo} />, {
      wrapper: Wrapper,
    })
    await waitFor(() => screen.getByTestId('deviation-row-0'))
    await userEvent.click(screen.getByTestId('deviation-row-0'))
    expect(onSeekTo).toHaveBeenCalledWith(10000)
  })

  it('T61D-5: shows kind badge on each row', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: () =>
            Promise.resolve({
              success: true,
              data: {
                items: [
                  {
                    id: 1,
                    sessionId: 'x',
                    eventType: 'plan_changed',
                    payload: { reason: 'warn: scope exceeded' },
                    createdAt: 1000,
                    byteOffset: 0,
                    sourceJsonlPath: null,
                  },
                ],
              },
            }),
        }),
      ),
    )
    render(<TimelineDeviations sessionId="test-session" sessionStart={0} onSeekTo={() => {}} />, {
      wrapper: Wrapper,
    })
    await waitFor(() => screen.getByTestId('deviation-row-0'))
    // kind badge should be visible in the row
    expect(screen.getByTestId('deviation-row-0').textContent).toMatch(/warn|plan|concern/)
  })
})

// ─── T61D-3: PlanDiff ─────────────────────────────────────────────────────────

describe('PlanDiff — T61D-3', () => {
  it('renders modal with testid', () => {
    render(
      <PlanDiff
        prevContent="line 1\nline 2"
        prevVersion={1}
        currContent="line 1\nline 3"
        currVersion={2}
        onClose={() => {}}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('plan-diff-modal')).toBeInTheDocument()
  })

  it('shows version labels', () => {
    render(
      <PlanDiff
        prevContent="old"
        prevVersion={1}
        currContent="new"
        currVersion={2}
        onClose={() => {}}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByText(/v1/)).toBeInTheDocument()
    expect(screen.getByText(/v2/)).toBeInTheDocument()
  })

  it('shows "identical" badge when content same', () => {
    render(<PlanDiff prevContent="same content" currContent="same content" onClose={() => {}} />, {
      wrapper: Wrapper,
    })
    expect(screen.getByText('identical')).toBeInTheDocument()
  })

  it('shows change count badge when content differs', () => {
    render(
      <PlanDiff prevContent="line a\nline b" currContent="line a\nline c" onClose={() => {}} />,
      { wrapper: Wrapper },
    )
    // Should show some change count
    expect(screen.getByTestId('plan-diff-modal').textContent).toMatch(/change/)
  })

  it('calls onClose when backdrop clicked', async () => {
    const onClose = vi.fn()
    render(<PlanDiff prevContent="a" currContent="b" onClose={onClose} />, { wrapper: Wrapper })
    // Click the backdrop (the outermost div)
    fireEvent.click(screen.getByTestId('plan-diff-modal'))
    expect(onClose).toHaveBeenCalled()
  })

  it('calls onClose when Escape pressed', async () => {
    const onClose = vi.fn()
    render(<PlanDiff prevContent="a" currContent="b" onClose={onClose} />, { wrapper: Wrapper })
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })
})
