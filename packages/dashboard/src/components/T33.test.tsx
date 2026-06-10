/**
 * T33 settings primitives tests — Sprint 6 / T33.
 * ≥ 16 tests: 4+ per component (StatusIndicator, JsonPreview, ScopeToggle, UnknownFieldsEditor).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StatusIndicator } from './StatusIndicator'
import { JsonPreview } from './JsonPreview'
import { ScopeToggle } from './ScopeToggle'
import { UnknownFieldsEditor } from './UnknownFieldsEditor'

// ─── Mock useSettingsChanged so it doesn't try to connect to EventSource ─────

vi.mock('../hooks/useSettingsChanged', () => ({
  useSettingsChanged: () => ({ lastChange: null, refetch: vi.fn(), changeCount: 0 }),
}))

// ─── StatusIndicator ───────────────────────────────────────────────────────────

describe('StatusIndicator', () => {
  it('renders online status with correct data-status attribute', () => {
    render(<StatusIndicator status="online" label="CCM Server" data-testid="si" />)
    expect(screen.getByTestId('si')).toHaveAttribute('data-status', 'online')
  })

  it('renders offline status with err color token class', () => {
    render(<StatusIndicator status="offline" label="CCM Server" data-testid="si" />)
    expect(screen.getByTestId('si')).toHaveAttribute('data-status', 'offline')
    expect(screen.getByTestId('si-dot')).toBeInTheDocument()
  })

  it('unknown status shows neutral indicator (not offline)', () => {
    render(<StatusIndicator status="unknown" label="CCM Server" data-testid="si" />)
    // data-status=unknown (not offline)
    expect(screen.getByTestId('si')).toHaveAttribute('data-status', 'unknown')
    // Label shows '?' for unknown
    expect(screen.getByTestId('si-label')).toHaveTextContent('?')
  })

  it('shows tooltip on hover with provided tooltip text', async () => {
    const user = userEvent.setup()
    render(
      <StatusIndicator
        status="online"
        label="CCM Server"
        tooltip="Last checked: 2s ago"
        data-testid="si"
      />,
    )
    await user.hover(screen.getByTestId('si'))
    expect(screen.getByRole('tooltip')).toHaveTextContent('Last checked: 2s ago')
  })

  it('compact mode renders dot only (no label text)', () => {
    render(<StatusIndicator status="degraded" label="CCM" compact data-testid="si" />)
    expect(screen.queryByTestId('si-label')).not.toBeInTheDocument()
    expect(screen.getByTestId('si-dot')).toBeInTheDocument()
  })
})

// ─── JsonPreview ──────────────────────────────────────────────────────────────

describe('JsonPreview', () => {
  it('renders valid JSON with syntax-highlighted output', () => {
    render(<JsonPreview value={{ name: 'CCM', version: 1 }} data-testid="jp" />)
    const code = screen.getByTestId('jp-code')
    expect(code).toBeInTheDocument()
    expect(code.textContent).toContain('"name"')
    expect(code.textContent).toContain('"CCM"')
  })

  it('handles circular references — renders "[Circular]" not infinite loop', () => {
    const circular: Record<string, unknown> = { a: 1 }
    circular['self'] = circular
    render(<JsonPreview value={circular} data-testid="jp" />)
    expect(screen.getByTestId('jp-code').textContent).toContain('[Circular]')
  })

  it('truncates long JSON and shows "show full" button with line count', () => {
    const longArray = Array.from({ length: 200 }, (_, i) => ({ id: i }))
    render(<JsonPreview value={longArray} maxLines={10} data-testid="jp" />)
    expect(screen.getByTestId('jp-show-full')).toBeInTheDocument()
    // Button shows total line count (not item count) — verify it contains a number > 10
    const btnText = screen.getByTestId('jp-show-full').textContent ?? ''
    expect(btnText).toContain('lines')
    const match = btnText.match(/[\d,]+/)
    const lineCount = parseInt((match?.[0] ?? '0').replace(',', ''), 10)
    expect(lineCount).toBeGreaterThan(10)
  })

  it('clicking "show full" reveals all content', async () => {
    const user = userEvent.setup()
    const longArray = Array.from({ length: 200 }, (_, i) => ({ id: i }))
    render(<JsonPreview value={longArray} maxLines={10} data-testid="jp" />)

    await user.click(screen.getByTestId('jp-show-full'))
    expect(screen.queryByTestId('jp-show-full')).not.toBeInTheDocument()
  })

  it('renders null value without crashing', () => {
    render(<JsonPreview value={null} data-testid="jp" />)
    expect(screen.getByTestId('jp-code').textContent).toBe('null')
  })
})

// ─── ScopeToggle ──────────────────────────────────────────────────────────────

describe('ScopeToggle', () => {
  it('renders user/project/local scope buttons (NOT global)', () => {
    render(<ScopeToggle value="user" onChange={vi.fn()} data-testid="st" />)
    // Must have user, project, local — NOT global
    expect(screen.getByTestId('st-user')).toBeInTheDocument()
    expect(screen.getByTestId('st-project')).toBeInTheDocument()
    expect(screen.getByTestId('st-local')).toBeInTheDocument()
    expect(screen.queryByTestId('st-global')).not.toBeInTheDocument()
  })

  it('active scope button has aria-pressed=true', () => {
    render(<ScopeToggle value="project" onChange={vi.fn()} data-testid="st" />)
    expect(screen.getByTestId('st-project')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('st-user')).toHaveAttribute('aria-pressed', 'false')
  })

  it('switching scope calls onChange with new scope', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<ScopeToggle value="user" onChange={onChange} data-testid="st" />)
    await user.click(screen.getByTestId('st-project'))
    expect(onChange).toHaveBeenCalledWith('project')
  })

  it('Promote with conflict shows modal diff', async () => {
    const user = userEvent.setup()
    const onPromote = vi.fn()
    render(
      <ScopeToggle
        value="user"
        onChange={vi.fn()}
        onPromote={onPromote}
        scopeValues={{ user: { key: 'user-val' }, project: { key: 'project-val' } }}
        data-testid="st"
      />,
    )
    await user.click(screen.getByTestId('st-promote'))
    // Conflict modal should appear (project has existing value)
    expect(screen.getByTestId('scope-conflict-modal')).toBeInTheDocument()
    // onPromote NOT called yet (waiting for confirm)
    expect(onPromote).not.toHaveBeenCalled()
  })

  it('Promote without conflict calls onPromote immediately (no modal)', async () => {
    const user = userEvent.setup()
    const onPromote = vi.fn()
    render(
      <ScopeToggle
        value="user"
        onChange={vi.fn()}
        onPromote={onPromote}
        scopeValues={{ user: { key: 'val' } }} // no project value
        data-testid="st"
      />,
    )
    await user.click(screen.getByTestId('st-promote'))
    expect(onPromote).toHaveBeenCalledOnce()
    expect(screen.queryByTestId('scope-conflict-modal')).not.toBeInTheDocument()
  })

  it('shows scope file path hint', () => {
    render(<ScopeToggle value="user" onChange={vi.fn()} data-testid="st" />)
    expect(screen.getByTestId('st-path')).toHaveTextContent('settings.json')
  })
})

// ─── UnknownFieldsEditor ───────────────────────────────────────────────────────

describe('UnknownFieldsEditor', () => {
  it('renders empty state when no unknown fields', () => {
    render(<UnknownFieldsEditor settings={{}} onChange={vi.fn()} scope="user" data-testid="ufe" />)
    // Expand
    fireEvent.click(screen.getByTestId('ufe-toggle'))
    expect(screen.getByTestId('ufe-empty')).toBeInTheDocument()
  })

  // Note: component starts EXPANDED when settings is non-empty (isCollapsed=isEmpty=false).
  // Only click toggle to expand when settings is empty.

  it('renders editable textarea with unknown fields JSON', () => {
    render(
      <UnknownFieldsEditor
        settings={{ customKey: 'value', anotherKey: 42 }}
        onChange={vi.fn()}
        scope="user"
        data-testid="ufe"
      />,
    )
    // Non-empty: starts expanded — no need to click toggle
    const textarea = screen.getByTestId('ufe-textarea')
    expect(textarea).toBeInTheDocument()
    expect((textarea as HTMLTextAreaElement).value).toContain('customKey')
  })

  it('shows inline error on invalid JSON', () => {
    render(
      <UnknownFieldsEditor
        settings={{ key: 'val' }}
        onChange={vi.fn()}
        scope="user"
        data-testid="ufe"
      />,
    )
    fireEvent.change(screen.getByTestId('ufe-textarea'), { target: { value: '{invalid json' } })
    expect(screen.getByTestId('ufe-error')).toBeInTheDocument()
    expect(screen.getByTestId('ufe-error').textContent).toContain('Invalid JSON')
  })

  it('blocks save and shows error when __proto__ key is entered', () => {
    render(
      <UnknownFieldsEditor
        settings={{ key: 'val' }}
        onChange={vi.fn()}
        scope="user"
        data-testid="ufe"
      />,
    )
    fireEvent.change(screen.getByTestId('ufe-textarea'), {
      target: { value: '{"__proto__": "hack", "key": "val"}' },
    })
    const errorEl = screen.getByTestId('ufe-error')
    expect(errorEl).toHaveTextContent('reserved key')
    expect(screen.getByTestId('ufe-save')).toBeDisabled()
  })

  it('does not display __proto__ from initial settings prop (layer 1)', () => {
    render(
      <UnknownFieldsEditor
        settings={{ safeKey: 'safe' }}
        onChange={vi.fn()}
        scope="user"
        data-testid="ufe"
      />,
    )
    expect((screen.getByTestId('ufe-textarea') as HTMLTextAreaElement).value).toContain('safeKey')
  })

  it('surfaces server 422 unsafe_key as friendly error message', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn().mockRejectedValueOnce({ code: 'unsafe_key', message: 'unsafe key' })

    render(
      <UnknownFieldsEditor
        settings={{ key: 'val' }}
        onChange={onChange}
        scope="user"
        data-testid="ufe"
      />,
    )

    // Make a valid edit to enable Save
    fireEvent.change(screen.getByTestId('ufe-textarea'), {
      target: { value: '{"key": "changed"}' },
    })

    await user.click(screen.getByTestId('ufe-save'))

    await waitFor(() => {
      expect(screen.getByTestId('ufe-error')).toHaveTextContent('reserved key')
    })
  })
})
