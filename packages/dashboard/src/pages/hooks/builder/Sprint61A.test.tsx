/**
 * Sprint 61A tests — Hooks spec compliance.
 * T61A-1: 28 events with categories
 * T61A-2: EventSelector grouped by category
 * T61A-3: McpToolEditor renders
 * T61A-4: HttpHeadersEditor renders
 * T61A-5: ExtraFieldsEditor — if field
 * T61A-6: ExtraFieldsEditor — timeout field
 * T61A-7: MatcherInput mode hint
 * T61A-8: ExtraFieldsEditor — async + shell
 * T61A-9: HttpHeadersEditor — headers + env vars
 * T61A-10: ExtraFieldsEditor — statusMessage
 * T61A-11: ExtraFieldsEditor — once checkbox
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import {
  HOOK_EVENTS,
  HOOK_EVENT_CATEGORIES,
  EXECUTION_TYPES,
  detectMatcherMode,
  DEFAULT_EXTRA_FIELDS,
  type HookEvent,
  type HookExtraFields,
} from './buildHookConfig'
import { EventSelector } from './EventSelector'
import { MatcherInput } from './MatcherInput'
import { McpToolEditor } from './McpToolEditor'
import { HttpHeadersEditor } from './HttpHeadersEditor'
import { ExtraFieldsEditor } from './ExtraFieldsEditor'

// ─── T61A-1: 28 events in HOOK_EVENTS ────────────────────────────────────────

describe('buildHookConfig — T61A-1: 28 events', () => {
  it('has at least 28 events total (spec baseline)', () => {
    expect(HOOK_EVENTS.length).toBeGreaterThanOrEqual(28)
  })

  it('every event has category field', () => {
    for (const e of HOOK_EVENTS) {
      expect(e.category).toBeDefined()
      expect(HOOK_EVENT_CATEGORIES).toContain(e.category)
    }
  })

  it('has all 10 categories represented', () => {
    const categoriesInEvents = new Set(HOOK_EVENTS.map((e) => e.category))
    for (const cat of HOOK_EVENT_CATEGORIES) {
      expect(categoriesInEvents.has(cat)).toBe(true)
    }
  })

  it('includes new spec events (Setup, StopFailure, PostToolBatch, etc)', () => {
    const values = HOOK_EVENTS.map((e) => e.value)
    expect(values).toContain('Setup')
    expect(values).toContain('StopFailure')
    expect(values).toContain('PostToolBatch')
    expect(values).toContain('PostToolUseFailure')
    expect(values).toContain('PermissionDenied')
    expect(values).toContain('SubagentStart')
    expect(values).toContain('Elicitation')
    expect(values).toContain('ElicitationResult')
  })

  it('includes command, http, mcp_tool in EXECUTION_TYPES', () => {
    const types = EXECUTION_TYPES.map((t) => t.value)
    expect(types).toContain('command')
    expect(types).toContain('http')
    expect(types).toContain('mcp_tool')
  })
})

// ─── T61A-7: detectMatcherMode ────────────────────────────────────────────────

describe('detectMatcherMode (T61A-7)', () => {
  it('returns "all" for empty/wildcard patterns', () => {
    expect(detectMatcherMode('')).toBe('all')
    expect(detectMatcherMode('.*')).toBe('all')
    expect(detectMatcherMode('*')).toBe('all')
  })

  it('returns "exact" for plain tool names', () => {
    expect(detectMatcherMode('Bash')).toBe('exact')
    expect(detectMatcherMode('Bash|Edit')).toBe('exact')
  })

  it('returns "regex" for real regex patterns', () => {
    expect(detectMatcherMode('Bash.*')).toBe('regex')
    expect(detectMatcherMode('^Edit$')).toBe('regex')
    expect(detectMatcherMode('[A-Z]')).toBe('regex')
  })
})

// ─── T61A-2: EventSelector — category grouping ────────────────────────────────

describe('EventSelector — T61A-2: category grouping', () => {
  function renderSelector(event: HookEvent = 'PreToolUse') {
    const onChange = () => {}
    render(<EventSelector event={event} onChange={onChange} />)
  }

  it('renders all 10 category sections', () => {
    renderSelector()
    for (const cat of HOOK_EVENT_CATEGORIES) {
      expect(screen.getByTestId(`event-category-${cat.toLowerCase()}`)).toBeInTheDocument()
    }
  })

  it('renders all 28 event options', () => {
    renderSelector()
    for (const e of HOOK_EVENTS) {
      expect(screen.getByTestId(`event-option-${e.value.toLowerCase()}`)).toBeInTheDocument()
    }
  })

  it('pre-selects the passed event', () => {
    renderSelector('SessionStart')
    const radio = screen.getByDisplayValue('SessionStart') as HTMLInputElement
    expect(radio.checked).toBe(true)
  })
})

// ─── T61A-7: MatcherInput mode hint ──────────────────────────────────────────

describe('MatcherInput — T61A-7: matcher mode hint', () => {
  it('shows "all" mode for .* pattern', () => {
    render(<MatcherInput matcher=".*" matcherPreview={['Bash', 'Edit']} onChange={() => {}} />)
    expect(screen.getByTestId('matcher-mode-hint')).toHaveTextContent(/Matches all tools/i)
  })

  it('shows "exact" mode for plain tool name', () => {
    render(<MatcherInput matcher="Bash" matcherPreview={['Bash']} onChange={() => {}} />)
    expect(screen.getByTestId('matcher-mode-hint')).toHaveTextContent(/Exact/i)
  })

  it('shows "regex" mode for complex pattern', () => {
    render(<MatcherInput matcher="Bash.*" matcherPreview={['Bash']} onChange={() => {}} />)
    expect(screen.getByTestId('matcher-mode-hint')).toHaveTextContent(/Regex/i)
  })

  it('does not show mode hint on invalid regex (null preview)', () => {
    render(<MatcherInput matcher="[invalid" matcherPreview={null} onChange={() => {}} />)
    expect(screen.queryByTestId('matcher-mode-hint')).not.toBeInTheDocument()
    expect(screen.getByTestId('matcher-error')).toBeInTheDocument()
  })
})

// ─── T61A-3: McpToolEditor ────────────────────────────────────────────────────

describe('McpToolEditor — T61A-3', () => {
  function makeExtra(partial?: Partial<HookExtraFields>): HookExtraFields {
    return { ...DEFAULT_EXTRA_FIELDS, ...partial }
  }

  it('renders all mcp_tool fields', () => {
    render(<McpToolEditor extra={makeExtra()} onChange={() => {}} />)
    expect(screen.getByTestId('mcp-tool-editor')).toBeInTheDocument()
    expect(screen.getByTestId('mcp-server-input')).toBeInTheDocument()
    expect(screen.getByTestId('mcp-tool-name-input')).toBeInTheDocument()
    expect(screen.getByTestId('mcp-tool-input')).toBeInTheDocument()
  })

  it('calls onChange with mcpServer when typing in server field', async () => {
    const onChange = vi.fn()
    render(<McpToolEditor extra={makeExtra()} onChange={onChange} />)
    await userEvent.type(screen.getByTestId('mcp-server-input'), 'my-server')
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ mcpServer: expect.stringContaining('m') }),
    )
  })
})

// ─── T61A-4/T61A-9: HttpHeadersEditor ────────────────────────────────────────

describe('HttpHeadersEditor — T61A-4/T61A-9', () => {
  function makeExtra(partial?: Partial<HookExtraFields>): HookExtraFields {
    return { ...DEFAULT_EXTRA_FIELDS, ...partial }
  }

  it('renders headers editor with empty state', () => {
    render(<HttpHeadersEditor extra={makeExtra()} onChange={() => {}} />)
    expect(screen.getByTestId('http-headers-editor')).toBeInTheDocument()
    expect(screen.getByTestId('headers-empty')).toBeInTheDocument()
  })

  it('adds a header row when "Add header" clicked', async () => {
    let extra = makeExtra()
    const onChange = vi.fn((partial: Partial<HookExtraFields>) => {
      extra = { ...extra, ...partial }
    })
    const { rerender } = render(<HttpHeadersEditor extra={extra} onChange={onChange} />)
    await userEvent.click(screen.getByTestId('add-header-btn'))
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ headers: [{ key: '', value: '' }] }),
    )
    rerender(
      <HttpHeadersEditor
        extra={{ ...extra, headers: [{ key: '', value: '' }] }}
        onChange={onChange}
      />,
    )
    expect(screen.getByTestId('header-row-0')).toBeInTheDocument()
  })

  it('adds an env var chip', async () => {
    let extra = makeExtra()
    const onChange = vi.fn((partial: Partial<HookExtraFields>) => {
      extra = { ...extra, ...partial }
    })
    const { rerender } = render(<HttpHeadersEditor extra={extra} onChange={onChange} />)
    fireEvent.change(screen.getByTestId('env-var-input'), { target: { value: 'MY_TOKEN' } })
    await userEvent.click(screen.getByTestId('add-env-var-btn'))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ allowedEnvVars: ['MY_TOKEN'] }))
    rerender(
      <HttpHeadersEditor extra={{ ...extra, allowedEnvVars: ['MY_TOKEN'] }} onChange={onChange} />,
    )
    expect(screen.getByTestId('env-chip-MY_TOKEN')).toBeInTheDocument()
  })

  it('removes an env var chip', async () => {
    const onChange = vi.fn()
    render(
      <HttpHeadersEditor extra={makeExtra({ allowedEnvVars: ['MY_TOKEN'] })} onChange={onChange} />,
    )
    await userEvent.click(screen.getByLabelText('Remove env var MY_TOKEN'))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ allowedEnvVars: [] }))
  })

  it('adds env var on Enter key', async () => {
    const onChange = vi.fn()
    render(<HttpHeadersEditor extra={makeExtra()} onChange={onChange} />)
    const input = screen.getByTestId('env-var-input')
    fireEvent.change(input, { target: { value: 'API_KEY' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ allowedEnvVars: ['API_KEY'] }))
  })
})

// ─── T61A-5/6/8/10/11: ExtraFieldsEditor ─────────────────────────────────────

describe('ExtraFieldsEditor — T61A-5..11', () => {
  function makeExtra(partial?: Partial<HookExtraFields>): HookExtraFields {
    return { ...DEFAULT_EXTRA_FIELDS, ...partial }
  }

  it('T61A-5: renders if-rule input', () => {
    render(<ExtraFieldsEditor execType="command" extra={makeExtra()} onChange={() => {}} />)
    expect(screen.getByTestId('hook-if-input')).toBeInTheDocument()
  })

  it('T61A-5: calls onChange with ifRule when typing', async () => {
    const onChange = vi.fn()
    render(<ExtraFieldsEditor execType="command" extra={makeExtra()} onChange={onChange} />)
    await userEvent.type(screen.getByTestId('hook-if-input'), 'Bash(git *)')
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ ifRule: expect.stringContaining('B') }),
    )
  })

  it('T61A-6: renders timeout input', () => {
    render(<ExtraFieldsEditor execType="command" extra={makeExtra()} onChange={() => {}} />)
    expect(screen.getByTestId('hook-timeout-input')).toBeInTheDocument()
  })

  it('T61A-6: timeout is number input', () => {
    render(<ExtraFieldsEditor execType="command" extra={makeExtra()} onChange={() => {}} />)
    const input = screen.getByTestId('hook-timeout-input') as HTMLInputElement
    expect(input.type).toBe('number')
  })

  it('T61A-8: renders shell options for command type', () => {
    render(<ExtraFieldsEditor execType="command" extra={makeExtra()} onChange={() => {}} />)
    expect(screen.getByTestId('shell-option-default')).toBeInTheDocument()
    expect(screen.getByTestId('shell-option-bash')).toBeInTheDocument()
    expect(screen.getByTestId('shell-option-powershell')).toBeInTheDocument()
  })

  it('T61A-8: does NOT render shell options for http type', () => {
    render(<ExtraFieldsEditor execType="http" extra={makeExtra()} onChange={() => {}} />)
    expect(screen.queryByTestId('shell-option-bash')).not.toBeInTheDocument()
  })

  it('T61A-8: renders async checkbox for command type', () => {
    render(<ExtraFieldsEditor execType="command" extra={makeExtra()} onChange={() => {}} />)
    expect(screen.getByTestId('async-checkbox')).toBeInTheDocument()
    expect(screen.getByTestId('async-rewake-checkbox')).toBeInTheDocument()
  })

  it('T61A-8: asyncRewake disabled when async is false', () => {
    render(
      <ExtraFieldsEditor
        execType="command"
        extra={makeExtra({ async: false })}
        onChange={() => {}}
      />,
    )
    const rewake = screen.getByTestId('async-rewake-checkbox') as HTMLInputElement
    expect(rewake.disabled).toBe(true)
  })

  it('T61A-8: asyncRewake enabled when async is true', () => {
    render(
      <ExtraFieldsEditor
        execType="command"
        extra={makeExtra({ async: true })}
        onChange={() => {}}
      />,
    )
    const rewake = screen.getByTestId('async-rewake-checkbox') as HTMLInputElement
    expect(rewake.disabled).toBe(false)
  })

  it('T61A-10: renders statusMessage input', () => {
    render(<ExtraFieldsEditor execType="command" extra={makeExtra()} onChange={() => {}} />)
    expect(screen.getByTestId('hook-status-message-input')).toBeInTheDocument()
  })

  it('T61A-11: renders once checkbox', () => {
    render(<ExtraFieldsEditor execType="command" extra={makeExtra()} onChange={() => {}} />)
    expect(screen.getByTestId('once-checkbox')).toBeInTheDocument()
  })

  it('T61A-11: once checkbox calls onChange when toggled', async () => {
    const onChange = vi.fn()
    render(
      <ExtraFieldsEditor
        execType="command"
        extra={makeExtra({ once: false })}
        onChange={onChange}
      />,
    )
    await userEvent.click(screen.getByTestId('once-checkbox'))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ once: true }))
  })
})
