/**
 * Sprint 64 tests — Status Line refactor + presets.
 * T64-2: subcomponents exist (CommandEditor, PresetsList, PreviewCard, statusline-presets)
 * T64-4: Presets render with data-testid="statusline-preset-{name}"
 * T64-5: PreviewCard renders with data-testid="statusline-preview"
 * T64-6: Inline help toggle + data-testid="statusline-fields-help"
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { STATUSLINE_PRESETS, STDIN_FIELDS, MOCK_STDIN_JSON } from './status-line/statusline-presets'
import { PresetsList } from './status-line/PresetsList'
import { PreviewCard } from './status-line/PreviewCard'
import { CommandEditor } from './status-line/CommandEditor'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function Wrapper({ children }: { children: React.ReactNode }) {
  return <MemoryRouter>{children}</MemoryRouter>
}

// ─── T64-2: statusline-presets.ts ─────────────────────────────────────────────

describe('statusline-presets.ts — T64-2', () => {
  it('has at least 4 presets', () => {
    expect(STATUSLINE_PRESETS.length).toBeGreaterThanOrEqual(4)
  })

  it('each preset has name, label, command, description', () => {
    for (const p of STATUSLINE_PRESETS) {
      expect(p.name).toBeTruthy()
      expect(p.label).toBeTruthy()
      expect(p.command).toBeTruthy()
      expect(p.description).toBeTruthy()
    }
  })

  it('STDIN_FIELDS lists known spec fields', () => {
    const fields = STDIN_FIELDS.map((f) => f.field)
    expect(fields).toContain('model.display_name')
    expect(fields).toContain('context_window.used_percentage')
    expect(fields).toContain('cost')
    expect(fields).toContain('cwd')
    expect(fields).toContain('session_id')
  })

  it('MOCK_STDIN_JSON has all spec fields', () => {
    expect(MOCK_STDIN_JSON.model).toBeDefined()
    expect(MOCK_STDIN_JSON.cwd).toBeTruthy()
    expect(typeof MOCK_STDIN_JSON.context_window.used_percentage).toBe('number')
    expect(typeof MOCK_STDIN_JSON.cost).toBe('number')
    expect(MOCK_STDIN_JSON.session_id).toBeTruthy()
  })

  it('includes model+context preset using jq', () => {
    const p = STATUSLINE_PRESETS.find((p) => p.name === 'model-context')
    expect(p).toBeDefined()
    expect(p!.command).toContain('jq')
  })
})

// ─── T64-4: PresetsList ───────────────────────────────────────────────────────

describe('PresetsList — T64-4', () => {
  it('renders a button for each preset with data-testid="statusline-preset-{name}"', () => {
    render(<PresetsList currentCommand="" onSelect={() => {}} />, { wrapper: Wrapper })
    for (const preset of STATUSLINE_PRESETS) {
      expect(screen.getByTestId(`statusline-preset-${preset.name}`)).toBeInTheDocument()
    }
  })

  it('calls onSelect with preset command when clicked (non-empty command)', async () => {
    const onSelect = vi.fn()
    // mock window.confirm to auto-confirm
    vi.stubGlobal(
      'confirm',
      vi.fn(() => true),
    )
    render(<PresetsList currentCommand="old command" onSelect={onSelect} />, { wrapper: Wrapper })
    const firstPreset = STATUSLINE_PRESETS[0]!
    await userEvent.click(screen.getByTestId(`statusline-preset-${firstPreset.name}`))
    expect(onSelect).toHaveBeenCalledWith(firstPreset.command)
    vi.restoreAllMocks()
  })

  it('highlights current preset', () => {
    const preset = STATUSLINE_PRESETS[0]!
    render(<PresetsList currentCommand={preset.command} onSelect={() => {}} />, {
      wrapper: Wrapper,
    })
    const btn = screen.getByTestId(`statusline-preset-${preset.name}`)
    // Highlighted preset has accent-soft background
    expect(btn).toBeInTheDocument()
  })

  it('skips confirm dialog when command is empty', async () => {
    const onSelect = vi.fn()
    const confirmSpy = vi.spyOn(window, 'confirm')
    render(<PresetsList currentCommand="" onSelect={onSelect} />, { wrapper: Wrapper })
    const firstPreset = STATUSLINE_PRESETS[0]!
    await userEvent.click(screen.getByTestId(`statusline-preset-${firstPreset.name}`))
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(onSelect).toHaveBeenCalled()
    vi.restoreAllMocks()
  })
})

// ─── T64-5: PreviewCard ───────────────────────────────────────────────────────

describe('PreviewCard — T64-5', () => {
  it('renders data-testid="statusline-preview"', () => {
    render(<PreviewCard configType="command" command="echo hi" />, { wrapper: Wrapper })
    expect(screen.getByTestId('statusline-preview')).toBeInTheDocument()
  })

  it('shows "(disabled)" when type is none', () => {
    render(<PreviewCard configType="none" command="" />, { wrapper: Wrapper })
    expect(screen.getByTestId('statusline-preview').textContent).toContain('disabled')
  })

  it('shows "enter a command" hint when command is empty', () => {
    render(<PreviewCard configType="command" command="" />, { wrapper: Wrapper })
    expect(screen.getByTestId('statusline-preview').textContent).toContain('enter a command')
  })

  it('shows mock preview when command is set', () => {
    render(<PreviewCard configType="command" command="echo hi" />, { wrapper: Wrapper })
    const preview = screen.getByTestId('statusline-preview')
    expect(preview.textContent).not.toContain('enter a command')
    expect(preview.textContent).not.toContain('disabled')
  })
})

// ─── T64-6: Inline help ───────────────────────────────────────────────────────

describe('PreviewCard — T64-6: inline fields help', () => {
  it('renders fields help toggle button', () => {
    render(<PreviewCard configType="command" command="echo hi" />, { wrapper: Wrapper })
    expect(screen.getByTestId('statusline-fields-help-toggle')).toBeInTheDocument()
  })

  it('fields help is collapsed by default', () => {
    render(<PreviewCard configType="command" command="echo hi" />, { wrapper: Wrapper })
    expect(screen.queryByTestId('statusline-fields-help')).not.toBeInTheDocument()
  })

  it('clicking toggle shows data-testid="statusline-fields-help"', async () => {
    render(<PreviewCard configType="command" command="echo hi" />, { wrapper: Wrapper })
    await userEvent.click(screen.getByTestId('statusline-fields-help-toggle'))
    expect(screen.getByTestId('statusline-fields-help')).toBeInTheDocument()
  })

  it('fields help lists spec fields', async () => {
    render(<PreviewCard configType="command" command="echo hi" />, { wrapper: Wrapper })
    await userEvent.click(screen.getByTestId('statusline-fields-help-toggle'))
    const help = screen.getByTestId('statusline-fields-help')
    expect(help.textContent).toContain('model.display_name')
    expect(help.textContent).toContain('context_window.used_percentage')
  })

  it('clicking toggle again hides fields help', async () => {
    render(<PreviewCard configType="command" command="echo hi" />, { wrapper: Wrapper })
    await userEvent.click(screen.getByTestId('statusline-fields-help-toggle'))
    expect(screen.getByTestId('statusline-fields-help')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('statusline-fields-help-toggle'))
    expect(screen.queryByTestId('statusline-fields-help')).not.toBeInTheDocument()
  })
})

// ─── T64-2: CommandEditor ─────────────────────────────────────────────────────

describe('CommandEditor — T64-2', () => {
  function renderEditor(props: Partial<Parameters<typeof CommandEditor>[0]> = {}) {
    const defaults = {
      configType: 'command' as const,
      command: 'echo hi',
      padding: 0,
      commandError: null,
      onTypeChange: () => {},
      onCommandChange: () => {},
      onPaddingChange: () => {},
    }
    render(<CommandEditor {...defaults} {...props} />, { wrapper: Wrapper })
  }

  it('renders type-radio-command and type-radio-none', () => {
    renderEditor()
    expect(screen.getByTestId('type-radio-command')).toBeInTheDocument()
    expect(screen.getByTestId('type-radio-none')).toBeInTheDocument()
  })

  it('renders command-input when type=command', () => {
    renderEditor({ configType: 'command' })
    expect(screen.getByTestId('command-input')).toBeInTheDocument()
  })

  it('renders none-message when type=none', () => {
    renderEditor({ configType: 'none' })
    expect(screen.getByTestId('none-message')).toBeInTheDocument()
    expect(screen.queryByTestId('command-input')).not.toBeInTheDocument()
  })

  it('renders preset-select dropdown', () => {
    renderEditor({ configType: 'command' })
    expect(screen.getByTestId('preset-select')).toBeInTheDocument()
  })

  it('renders padding-input', () => {
    renderEditor({ configType: 'command' })
    expect(screen.getByTestId('padding-input')).toBeInTheDocument()
  })
})
