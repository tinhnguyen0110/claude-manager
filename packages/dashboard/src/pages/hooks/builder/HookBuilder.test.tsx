/**
 * HookBuilder tests (Sprint 10 T10-1+2+3+6+8).
 *
 * Covers:
 * - Wizard navigation (Next/Back, step progress bar)
 * - Event/Matcher/Execution/Action/Script/Preview steps render
 * - Matcher live preview (valid regex vs invalid)
 * - Validate button: pending → success → issues display
 * - Live JSON preview updates on field change (T10-6)
 * - Save mutation on Preview step
 * - No proxy in execution type picker (Sprint 8E constraint)
 * - Escape key on 5 Sprint 9 modals (T10-8)
 * - useEscapeKey hook unit tests
 * - a11y: 0 axe violations on /hooks/builder
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { CommandRegistryProvider } from '../../../context/CommandRegistryContext'
import { setAuthToken, clearAuthToken } from '../../../api/client'
import { HookBuilder } from '../../HookBuilder'
import { renderHook } from '@testing-library/react'
import { useEscapeKey } from '../../../hooks/useEscapeKey'

// ─── Mock Monaco — jsdom can't render it ─────────────────────────────────────
vi.mock('@monaco-editor/react', () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea data-testid="monaco-mock" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}))

// ─── Mock SSE ─────────────────────────────────────────────────────────────────
vi.mock('../../../hooks/useSSE', () => ({
  useSSE: () => ({ events: [], connected: 'connected', dropped: 0, lastEventId: null }),
}))

// ─── Test utilities ───────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
}

function Wrapper({
  children,
  qc,
  path = '/hooks/builder',
}: {
  children: React.ReactNode
  qc: QueryClient
  path?: string
}) {
  return (
    <QueryClientProvider client={qc}>
      <CommandRegistryProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/hooks/builder" element={<>{children}</>} />
            <Route path="/hooks" element={<div data-testid="hooks-page">Hooks</div>} />
          </Routes>
        </MemoryRouter>
      </CommandRegistryProvider>
    </QueryClientProvider>
  )
}

function mockFetch(routes: Record<string, unknown>) {
  return vi.fn((url: string) => {
    const path = new URL(url).pathname
    const body = routes[path] ?? { success: true, data: {} }
    const isOk = (body as Record<string, unknown>).success !== false
    return Promise.resolve({
      ok: isOk,
      status: isOk ? 200 : 404,
      headers: { get: () => null },
      json: () => Promise.resolve(body),
    })
  })
}

const MOCK_VALIDATE_OK = {
  success: true,
  data: { ok: true, issues: [] },
}

const MOCK_VALIDATE_ERR = {
  success: true,
  data: {
    ok: false,
    issues: [{ kind: 'syntax', severity: 'error', line: 3, message: 'syntax error near `then`' }],
  },
}

// ─── HookBuilder wizard ───────────────────────────────────────────────────────

describe('HookBuilder wizard', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
    localStorage.clear()
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/hooks': { success: true, data: { definitions: [], instances: [] } },
      }),
    )
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('renders screen-hook-builder testid', () => {
    render(<HookBuilder />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(screen.getByTestId('screen-hook-builder')).toBeInTheDocument()
  })

  it('renders step progress bar with 6 steps', () => {
    render(<HookBuilder />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(screen.getByTestId('wizard-steps')).toBeInTheDocument()
    expect(screen.getByTestId('wizard-step-event')).toBeInTheDocument()
    expect(screen.getByTestId('wizard-step-preview')).toBeInTheDocument()
  })

  it('starts on Event step', () => {
    render(<HookBuilder />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(screen.getByTestId('step-event')).toBeInTheDocument()
  })

  it('Back button disabled on first step', () => {
    render(<HookBuilder />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(screen.getByTestId('wizard-back-btn')).toBeDisabled()
  })

  it('Next navigates to Matcher step', async () => {
    render(<HookBuilder />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await userEvent.click(screen.getByTestId('wizard-next-btn'))
    expect(screen.getByTestId('step-matcher')).toBeInTheDocument()
  })

  it('Back from Matcher returns to Event', async () => {
    render(<HookBuilder />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await userEvent.click(screen.getByTestId('wizard-next-btn'))
    await userEvent.click(screen.getByTestId('wizard-back-btn'))
    expect(screen.getByTestId('step-event')).toBeInTheDocument()
  })

  it('renders all 7 event options', () => {
    render(<HookBuilder />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(screen.getByTestId('event-option-pretooluse')).toBeInTheDocument()
    expect(screen.getByTestId('event-option-permissionrequest')).toBeInTheDocument()
    expect(screen.getByTestId('event-option-sessionstart')).toBeInTheDocument()
    expect(screen.getByTestId('event-option-stop')).toBeInTheDocument()
    expect(screen.getByTestId('event-option-posttooluse')).toBeInTheDocument()
    expect(screen.getByTestId('event-option-userpromptsubmit')).toBeInTheDocument()
    expect(screen.getByTestId('event-option-postcompact')).toBeInTheDocument()
  })

  it('does NOT offer proxy execution type (Sprint 8E constraint)', async () => {
    render(<HookBuilder />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    // Navigate to Execution step (step 3)
    await userEvent.click(screen.getByTestId('wizard-next-btn')) // -> Matcher
    await userEvent.click(screen.getByTestId('wizard-next-btn')) // -> Execution
    expect(screen.getByTestId('step-execution')).toBeInTheDocument()
    expect(screen.queryByText(/proxy/i)).not.toBeInTheDocument()
    expect(screen.getByTestId('exec-option-script')).toBeInTheDocument()
    expect(screen.getByTestId('exec-option-prompt')).toBeInTheDocument()
    expect(screen.getByTestId('exec-option-agent')).toBeInTheDocument()
  })
})

// ─── Matcher live preview ─────────────────────────────────────────────────────

describe('Matcher live preview', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
    vi.stubGlobal('fetch', mockFetch({}))
    localStorage.clear()
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  async function goToMatcher() {
    render(<HookBuilder />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await userEvent.click(screen.getByTestId('wizard-next-btn'))
    expect(screen.getByTestId('step-matcher')).toBeInTheDocument()
  }

  it('shows matching tools for valid regex', async () => {
    await goToMatcher()
    const input = screen.getByTestId('matcher-input')
    await userEvent.clear(input)
    await userEvent.type(input, 'Bash')
    expect(screen.getByTestId('matcher-preview')).toHaveTextContent('Bash')
  })

  it('shows error for invalid regex', async () => {
    await goToMatcher()
    const input = screen.getByTestId('matcher-input')
    // Use fireEvent.change to avoid userEvent bracket-key escaping issue with `[`
    fireEvent.change(input, { target: { value: '[invalid' } })
    expect(screen.getByTestId('matcher-error')).toBeInTheDocument()
  })

  it('disables Next when regex is invalid', async () => {
    await goToMatcher()
    const input = screen.getByTestId('matcher-input')
    fireEvent.change(input, { target: { value: '[bad' } })
    expect(screen.getByTestId('wizard-next-btn')).toBeDisabled()
  })
})

// ─── Validate button (T10-3) ──────────────────────────────────────────────────

describe('ValidateButton', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
    localStorage.clear()
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  // Navigate to Script step — explicitly verify each step transition
  async function goToScript() {
    render(<HookBuilder />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() => expect(screen.getByTestId('step-event')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('wizard-next-btn'))
    await waitFor(() => expect(screen.getByTestId('step-matcher')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('wizard-next-btn'))
    await waitFor(() => expect(screen.getByTestId('step-execution')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('wizard-next-btn'))
    await waitFor(() => expect(screen.getByTestId('step-action')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('wizard-next-btn'))
    await waitFor(() => expect(screen.getByTestId('step-script')).toBeInTheDocument())
  }

  it('shows Validate button on Script step', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks/validate': MOCK_VALIDATE_OK }))
    await goToScript()
    expect(screen.getByTestId('validate-btn')).toBeInTheDocument()
  })

  it('shows valid result on success', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks/validate': MOCK_VALIDATE_OK }))
    await goToScript()
    await userEvent.click(screen.getByTestId('validate-btn'))
    await waitFor(() => {
      expect(screen.getByTestId('validate-result')).toHaveTextContent('Valid')
    })
  })

  it('shows error issues on validation failure', async () => {
    // Set validate-error mock BEFORE rendering (so it's active when validate is called)
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks/validate': MOCK_VALIDATE_ERR }))
    await goToScript()
    await userEvent.click(screen.getByTestId('validate-btn'))
    await waitFor(() => {
      expect(screen.getByTestId('validate-issues')).toBeInTheDocument()
      expect(screen.getByTestId('validate-issue-0')).toHaveTextContent('syntax error')
    })
  })

  it('shows sandbox notice (not execute, Sprint 14 deferred)', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks/validate': MOCK_VALIDATE_OK }))
    await goToScript()
    expect(screen.getByText(/Sprint 14/)).toBeInTheDocument()
  })
})

// ─── Live JSON preview (T10-6) ────────────────────────────────────────────────

describe('Live JSON preview (T10-6)', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
    vi.stubGlobal('fetch', mockFetch({}))
    // Clear localStorage drafts so tests don't bleed into each other
    localStorage.clear()
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('renders live-json-preview in right rail', () => {
    render(<HookBuilder />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(screen.getByTestId('live-json-preview')).toBeInTheDocument()
  })

  it('shows unsaved pill in right-rail header when dirty', async () => {
    render(<HookBuilder />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    const sessionStartOption = screen.getByTestId('event-option-sessionstart')
    await userEvent.click(sessionStartOption)
    // Use right-rail preview's container — unsaved pill appears in header h1 and rail
    const unsavedPills = screen.getAllByText('unsaved')
    expect(unsavedPills.length).toBeGreaterThanOrEqual(1)
  })

  it('preview contains default event name (PreToolUse)', () => {
    render(<HookBuilder />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    const preview = screen.getByTestId('live-json-preview-code')
    expect(preview.textContent).toContain('PreToolUse')
  })
})

// ─── Monaco editor (T10-2) ────────────────────────────────────────────────────

describe('Monaco editor (T10-2)', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
    localStorage.clear()
    vi.stubGlobal('fetch', mockFetch({}))
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  async function goToScript() {
    render(<HookBuilder />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() => expect(screen.getByTestId('step-event')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('wizard-next-btn'))
    await waitFor(() => expect(screen.getByTestId('step-matcher')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('wizard-next-btn'))
    await waitFor(() => expect(screen.getByTestId('step-execution')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('wizard-next-btn'))
    await waitFor(() => expect(screen.getByTestId('step-action')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('wizard-next-btn'))
    await waitFor(() => expect(screen.getByTestId('step-script')).toBeInTheDocument())
  }

  it('renders Monaco mock on Script step', async () => {
    await goToScript()
    expect(screen.getByTestId('monaco-mock')).toBeInTheDocument()
  })

  it('updates script on Monaco change', async () => {
    await goToScript()
    const editor = screen.getByTestId('monaco-mock')
    await userEvent.clear(editor)
    await userEvent.type(editor, '#!/bin/bash\necho hello')
    expect((editor as HTMLTextAreaElement).value).toContain('echo hello')
  })
})

// ─── T10-5 Save flow ─────────────────────────────────────────────────────────

describe('T10-5 Save flow', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
    localStorage.clear()
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  async function goToPreview() {
    render(<HookBuilder />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    for (const testId of [
      'step-event',
      'step-matcher',
      'step-execution',
      'step-action',
      'step-script',
    ]) {
      await waitFor(() => expect(screen.getByTestId(testId)).toBeInTheDocument())
      await userEvent.click(screen.getByTestId('wizard-next-btn'))
    }
    await waitFor(() => expect(screen.getByTestId('step-preview')).toBeInTheDocument())
  }

  it('renders Preview step with save button', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({ '/api/hooks': { success: true, data: { definitions: [], instances: [] } } }),
    )
    await goToPreview()
    expect(screen.getByTestId('wizard-save-btn')).toBeInTheDocument()
    expect(screen.getByText(/Save hook/)).toBeInTheDocument()
  })

  it('shows success with scriptPath on save (script type)', async () => {
    const SAVE_RESPONSE = {
      success: true,
      data: {
        id: 'hd_new',
        name: 'pretooluse-hook',
        triggerEvent: 'PreToolUse',
        executionType: 'script',
        actionType: 'observe',
        isBuiltin: false,
        createdAt: 0,
        scriptPath: '/home/user/.ccm/hooks/custom-hd_new.sh',
      },
    }
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/hooks': { success: true, data: { definitions: [], instances: [] } },
        '/api/hooks/sync': { success: true, data: {} },
      }),
    )
    // Override for create call (POST)
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, opts?: RequestInit) => {
        const path = new URL(url).pathname
        if (path === '/api/hooks' && opts?.method === 'POST') {
          return Promise.resolve({
            ok: true,
            status: 201,
            headers: { get: () => null },
            json: () => Promise.resolve(SAVE_RESPONSE),
          })
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: () => Promise.resolve({ success: true, data: {} }),
        })
      }),
    )
    await goToPreview()
    await userEvent.click(screen.getByTestId('wizard-save-btn'))
    await waitFor(() => expect(screen.getByTestId('save-success')).toBeInTheDocument(), {
      timeout: 3000,
    })
    expect(screen.getByTestId('save-success').textContent).toContain('custom-hd_new.sh')
  })
})

// ─── useEscapeKey hook (T10-8) ────────────────────────────────────────────────

describe('useEscapeKey', () => {
  afterEach(() => vi.restoreAllMocks())

  it('calls onClose when Escape pressed', () => {
    const onClose = vi.fn()
    renderHook(() => useEscapeKey(onClose))
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('does NOT call onClose when other key pressed', () => {
    const onClose = vi.fn()
    renderHook(() => useEscapeKey(onClose))
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('does NOT call onClose when enabled=false', () => {
    const onClose = vi.fn()
    renderHook(() => useEscapeKey(onClose, false))
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('cleans up listener on unmount', () => {
    const onClose = vi.fn()
    const { unmount } = renderHook(() => useEscapeKey(onClose))
    unmount()
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(onClose).not.toHaveBeenCalled()
  })
})

// ─── a11y ─────────────────────────────────────────────────────────────────────

describe('/hooks/builder a11y', () => {
  it('has no axe violations on /hooks/builder route', async () => {
    const qc = makeQC()
    setAuthToken('test')
    vi.stubGlobal('fetch', mockFetch({}))

    const { default: axe } = await import('axe-core')
    const { container } = render(<HookBuilder />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })

    await waitFor(() => expect(screen.getByTestId('screen-hook-builder')).toBeInTheDocument())

    const results = await axe.run(container)
    expect(results.violations).toHaveLength(0)

    clearAuthToken()
    vi.restoreAllMocks()
  })
})

// ─── Sprint 56B — Refactor regression guards (T56B-1..10) ────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T56B-1..10 (pure refactor, NO new features).
//
// HookBuilder.tsx (1100 LOC) + RuleBuilder.tsx (953 LOC) split into focused primitives.
// Targets: each orchestrator < 100 LOC, each extracted file < 250 LOC.
//
// ALL existing tests above must keep passing after refactor (regression guards).
// These todos verify the refactor structure — file existence + correct exports.
// Tester verifies LOC counts with wc -l in T56B-12.

describe('HookBuilder + RuleBuilder refactor — Sprint 56B regression guards', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('HookBuilder.tsx orchestrator < 100 LOC after refactor')
  // Acceptance: wc -l packages/dashboard/src/pages/hooks/builder/HookBuilder.tsx ≤ 100
  // Was 1100 LOC before refactor. Tester verifies in T56B-12 full verify.

  it.todo('RuleBuilder.tsx orchestrator < 100 LOC after refactor')
  // Acceptance: wc -l packages/dashboard/src/pages/hooks/builder/RuleBuilder.tsx ≤ 100
  // Was 953 LOC before refactor.

  it.todo('buildHookConfig pure function in dedicated file')
  // Acceptance: hooks/builder/buildHookConfig.ts (or similar) exists and exports
  //   buildHookConfig(formState) → HookDefinition shape
  // Pure function — no React deps, testable in isolation

  it.todo('ValidateButton primitive in dedicated file')
  // Acceptance: hooks/builder/ValidateButton.tsx exports ValidateButton component
  // Renders data-testid="validate-btn" with validate/loading/success/error states

  it.todo('TriggerEventSelector primitive in dedicated file')
  // Acceptance: hooks/builder/TriggerEventSelector.tsx exports TriggerEventSelector
  // Renders event type dropdown with testid="trigger-event-selector"

  it.todo('ToolSelector primitive in dedicated file')
  // Acceptance: hooks/builder/ToolSelector.tsx exports ToolSelector
  // Renders tool name input/selector with testid="tool-selector"

  it.todo('ActionTypeSelector primitive in dedicated file')
  // Acceptance: hooks/builder/ActionTypeSelector.tsx exports ActionTypeSelector
  // Renders action type radio/select with testid="action-type-selector"

  it.todo('CommandEditor primitive in dedicated file')
  // Acceptance: hooks/builder/CommandEditor.tsx exports CommandEditor
  // Renders multi-line command textarea with testid="command-editor"

  it.todo('JsonPreview primitive in dedicated file')
  // Acceptance: hooks/builder/JsonPreview.tsx exports JsonPreview
  // Renders read-only JSON output with testid="json-preview"

  it.todo('useHookBuilderForm hook in dedicated file')
  // Acceptance: hooks/builder/useHookBuilderForm.ts exports useHookBuilderForm hook
  // Hook manages form state: triggerEvent, actionType, command, matcher, etc.
  // Returns { formState, setField, isValid, validationErrors, buildPayload }

  it.todo('ConditionEditor primitive in dedicated file (recursive preserved)')
  // Acceptance: hooks/builder/ConditionEditor.tsx exports ConditionEditor
  // CRITICAL: recursive condition nesting must still work after extraction
  // data-testid="condition-editor" + "add-condition-btn" + "condition-group"
  // Existing ConditionEditor tests (nesting, add/remove conditions) still pass

  it.todo('rule-types.ts has newLeaf + newRule factories')
  // Acceptance: hooks/builder/rule-types.ts exports newLeaf() and newRule()
  // newLeaf() → { type: 'leaf', field: '', op: '=', value: '' }
  // newRule() → { type: 'rule', operator: 'AND', conditions: [] }
  // Used by ConditionEditor to create new condition nodes

  it.todo('rule-format.ts has conditionSummary + actionColor + actionBg')
  // Acceptance: hooks/builder/rule-format.ts exports:
  //   conditionSummary(condition) → human-readable string
  //   actionColor(actionType) → CSS color string
  //   actionBg(actionType) → CSS background color string
  // Pure functions — no React deps

  it.todo('RuleBuilderForm primitive in dedicated file')
  // Acceptance: hooks/builder/RuleBuilderForm.tsx exports RuleBuilderForm
  // Renders the full rule builder form with testid="rule-builder-form"
  // Existing RuleBuilder tests still pass after extraction
})

// ─── Sprint 61A — Hooks spec compliance (T61A-1..14) ─────────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T61A-1..14.
// Reactive sprint: bringing HookBuilder into compliance with full Claude Code
// hooks spec (28 event types, handler types, field variants, etc.).
// No BE work. All existing HookBuilder tests must keep passing.

describe('HookBuilder — Sprint 61A spec compliance (T61A-1..14)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('HOOK_EVENTS includes all 28 spec event types')
  // Acceptance: HOOK_EVENTS constant (or EventSelector data source) contains
  //   exactly 28 event types per Claude Code hooks spec.
  // Verify: HOOK_EVENTS.length === 28 (or enumerate known types)
  // Known types include: PreToolUse, PostToolUse, PermissionRequest,
  //   SessionStart, Stop, UserPromptSubmit, PostCompact, Notification,
  //   PreCompact, (and additional subagent/orchestration events)

  it.todo('events are grouped by category (Lifecycle/Tool/Permission/Subagent/etc.)')
  // Acceptance: HOOK_EVENTS or EventSelector data has a `category` field per event
  //   Categories: Lifecycle, Tool, Permission, Subagent, Context, or similar
  // Verify: at least 3 distinct categories represented in event data

  it.todo('EventSelector renders category-grouped dropdown')
  // Acceptance: EventSelector component renders <optgroup> elements (or
  //   visually grouped sections) separating events by category
  // data-testid="event-selector" contains grouped options

  it.todo('"if permission" rule field accepts and saves')
  // Acceptance: for PermissionRequest event type, an "if" condition field renders
  //   data-testid="permission-if-input" or similar
  //   buildHookConfig output includes `{ if: <condition> }` when filled

  it.todo('timeout field with type-aware default placeholder')
  // Acceptance: command handler type shows data-testid="command-timeout-input"
  //   with placeholder based on handler type (e.g. "5000" for command, "30000" for http)
  //   Value saved in buildHookConfig output as `timeout` field

  it.todo('matcher mode hint shows match-all/exact-list/regex')
  // Acceptance: MatcherInput component shows a hint below the input indicating
  //   current interpretation: "match all" (when ".*"), "exact match" (no special chars),
  //   or "regex" (when regex syntax detected)
  // data-testid="matcher-mode-hint" or aria-describedby attribute

  it.todo('mcp_tool handler type renders server/tool/input editor')
  // Acceptance: when handler type = "mcp_tool", renders 3 fields:
  //   data-testid="mcp-server-input", "mcp-tool-input", "mcp-tool-input-schema"
  //   buildHookConfig output: { type: "mcp_tool", server: "...", tool: "...", input: {...} }

  it.todo('command async checkbox emits async:true in config')
  // Acceptance: command handler type shows data-testid="command-async-checkbox"
  //   when checked: buildHookConfig output includes `async: true`
  //   when unchecked: `async` field absent or false in output

  it.todo('command asyncRewake implies async (mutually inclusive)')
  // Acceptance: checking data-testid="command-async-rewake-checkbox"
  //   automatically checks "command-async-checkbox" (asyncRewake implies async)
  //   buildHookConfig output: { async: true, asyncRewake: true }

  it.todo('command shell dropdown bash/powershell')
  // Acceptance: command handler type shows data-testid="command-shell-select"
  //   with options: bash, powershell (or sh/cmd/zsh as applicable)
  //   Selected shell appears in buildHookConfig output

  it.todo('http headers key-value editor')
  // Acceptance: http handler type shows data-testid="http-headers-editor"
  //   Key-value multi-row input for HTTP request headers
  //   buildHookConfig output: { headers: { "Authorization": "Bearer ...", ... } }

  it.todo('http allowedEnvVars chip multi-input')
  // Acceptance: http handler type shows data-testid="http-allowed-env-vars"
  //   chip/tag input for comma-separated env var names to forward
  //   buildHookConfig output: { allowedEnvVars: ["API_KEY", "TOKEN"] }

  it.todo('statusMessage field')
  // Acceptance: block/notify action types show data-testid="status-message-input"
  //   for the message shown to user when hook blocks/notifies
  //   buildHookConfig output: { statusMessage: "..." }

  it.todo('buildHookConfig output for new event types matches spec')
  // Acceptance: for each new event type, buildHookConfig(formState) produces
  //   JSON matching the Claude Code hooks spec schema for that event.
  // Key events to verify: PermissionRequest (with `if` field),
  //   mcp_tool (with server/tool/input), PostCompact (with tokens fields)
  // Pure function test — no React needed if buildHookConfig is extracted
})
