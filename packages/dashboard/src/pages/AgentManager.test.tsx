/**
 * Sprint 19 T19-4 — AgentManager vitest (Gate 2 implementation).
 *
 * Tests cover T19-3:
 * - Lists 4 agents with name/description/color
 * - Click Edit → form populated with agent data
 * - Save → PUT triggered with updated fields
 * - Delete click → confirm modal → cancel=no DELETE, confirm=DELETE called
 * - Architect delete DISABLED at FE (UX guard)
 * - YAML preview updates live as form fields change
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CommandRegistryProvider } from '../context/CommandRegistryContext'
import { setAuthToken, clearAuthToken } from '../api/client'
import { AgentManager } from './AgentManager'

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const MOCK_AGENTS = {
  success: true,
  data: {
    items: [
      {
        scope: 'project',
        name: 'architect',
        description: 'Lead architect agent',
        color: '#ff6b35',
        model: 'claude-opus-4-7',
      },
      {
        scope: 'project',
        name: 'be',
        description: 'Backend engineer agent',
        color: '#4a90d9',
        model: 'claude-sonnet-4-6',
      },
      {
        scope: 'project',
        name: 'fe',
        description: 'Frontend engineer agent',
        color: '#7ed321',
        model: 'claude-sonnet-4-6',
      },
      {
        scope: 'project',
        name: 'tester',
        description: 'QA tester agent',
        color: '#f5a623',
        model: 'claude-haiku-4-5-20251001',
      },
    ],
  },
}

const MOCK_ARCHITECT_DETAIL = {
  success: true,
  data: {
    scope: 'project',
    name: 'architect',
    description: 'Lead architect agent',
    model: 'claude-opus-4-7',
    memory: 'project',
    color: '#ff6b35',
    body: '# Architect playbook\n\nOwns sprint planning and dispatch.',
  },
}

const MOCK_SAVE_RESPONSE = {
  success: true,
  data: { scope: 'project', name: 'be', description: 'Updated BE agent', color: '#4a90d9' },
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
}

function mockFetch(routes: Record<string, { body: unknown; status?: number; method?: string }>) {
  return vi.fn((url: string, opts?: RequestInit) => {
    const path = new URL(url).pathname
    const method = opts?.method ?? 'GET'
    const key = `${method}:${path}`
    const match = routes[key] ?? routes[path]
    if (!match) {
      return Promise.resolve({
        ok: false,
        status: 404,
        headers: { get: () => null },
        json: () => Promise.resolve({ success: false, error: { code: 'not_found' } }),
      })
    }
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
        <MemoryRouter initialEntries={['/agents']}>
          <Routes>
            <Route path="/agents" element={<AgentManager />} />
          </Routes>
        </MemoryRouter>
      </CommandRegistryProvider>
    </QueryClientProvider>,
  )
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('AgentManager — agent list + edit + delete', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('lists 4 agents from API with name, description, color badge', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/agents/files': { body: MOCK_AGENTS },
      }),
    )
    renderManager()

    await waitFor(() => {
      for (const name of ['architect', 'be', 'fe', 'tester']) {
        expect(screen.getByTestId(`agent-card-${name}`)).toBeInTheDocument()
      }
    })

    // Each card shows description
    expect(screen.getByTestId('agent-card-architect').textContent).toContain('Lead architect agent')
    expect(screen.getByTestId('agent-card-be').textContent).toContain('Backend engineer agent')
  })

  it('clicking Edit on architect row populates form with agent data (description, model, body)', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/agents/files': { body: MOCK_AGENTS },
        '/api/agents/files/project/architect': { body: MOCK_ARCHITECT_DETAIL },
      }),
    )
    renderManager()

    await waitFor(() => expect(screen.getByTestId('agent-card-architect')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('edit-btn-architect'))

    // Modal opens
    await waitFor(() => expect(screen.getByTestId('agent-edit-modal')).toBeInTheDocument())

    // Form populated with architect detail
    await waitFor(() => {
      const desc = screen.getByTestId('agent-description') as HTMLTextAreaElement
      expect(desc.value).toBe('Lead architect agent')
    })

    // Body textarea contains plan
    await waitFor(() => {
      const body = screen.getByTestId('agent-body') as HTMLTextAreaElement
      expect(body.value).toContain('Architect playbook')
    })
  })

  it('Save button triggers PUT /api/agents/files/:scope/:name with updated fields', async () => {
    const fetchSpy = mockFetch({
      '/api/agents/files': { body: MOCK_AGENTS },
      '/api/agents/files/project/be': { body: { success: true, data: MOCK_AGENTS.data.items[1] } },
      'PUT:/api/agents/files/project/be': { body: MOCK_SAVE_RESPONSE },
    })
    vi.stubGlobal('fetch', fetchSpy)
    renderManager()

    await waitFor(() => expect(screen.getByTestId('agent-card-be')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('edit-btn-be'))
    await waitFor(() => expect(screen.getByTestId('agent-edit-modal')).toBeInTheDocument())

    // Change description
    const desc = screen.getByTestId('agent-description') as HTMLTextAreaElement
    await userEvent.clear(desc)
    await userEvent.type(desc, 'Updated BE agent')

    await userEvent.click(screen.getByTestId('agent-save-btn'))

    await waitFor(() => {
      const puts = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
        (args) =>
          String(args[0]).includes('/api/agents/files/project/be') && args[1]?.method === 'PUT',
      )
      expect(puts.length).toBeGreaterThanOrEqual(1)
    })
  })

  it('Delete click opens confirm modal; cancel = no DELETE; confirm = DELETE called', async () => {
    const fetchSpy = mockFetch({
      '/api/agents/files': { body: MOCK_AGENTS },
      'DELETE:/api/agents/files/project/tester': {
        body: { success: true, data: { deleted: true } },
      },
    })
    vi.stubGlobal('fetch', fetchSpy)
    renderManager()

    await waitFor(() => expect(screen.getByTestId('delete-btn-tester')).toBeInTheDocument())

    // Click delete on tester (not protected)
    await userEvent.click(screen.getByTestId('delete-btn-tester'))
    expect(screen.getByTestId('dangerous-confirm-modal')).toBeInTheDocument()

    // Cancel → no DELETE
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByTestId('dangerous-confirm-modal')).not.toBeInTheDocument()
    const deletesAfterCancel = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
      (args) => args[1]?.method === 'DELETE',
    )
    expect(deletesAfterCancel).toHaveLength(0)

    // Click again and confirm
    await userEvent.click(screen.getByTestId('delete-btn-tester'))
    const input = screen.getByTestId('dangerous-confirm-input')
    await userEvent.type(input, 'I CONFIRM')
    await userEvent.click(screen.getByTestId('dangerous-confirm-submit'))

    await waitFor(() => {
      const deletes = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
        (args) => args[1]?.method === 'DELETE',
      )
      expect(deletes.length).toBeGreaterThanOrEqual(1)
    })
  })

  it('architect agent Delete button disabled/hidden at FE (UX guard for protected agent)', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/agents/files': { body: MOCK_AGENTS } }))
    renderManager()

    await waitFor(() => expect(screen.getByTestId('delete-btn-architect')).toBeInTheDocument())

    // Delete button must be disabled for architect
    expect(screen.getByTestId('delete-btn-architect')).toBeDisabled()

    // Clicking disabled button should NOT open confirm modal
    await userEvent.click(screen.getByTestId('delete-btn-architect'))
    expect(screen.queryByTestId('dangerous-confirm-modal')).not.toBeInTheDocument()
  })

  it('YAML preview pane updates live as form fields change (no Save needed)', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/agents/files': { body: MOCK_AGENTS } }))
    renderManager()

    await waitFor(() => expect(screen.getByTestId('new-agent-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-agent-btn'))
    await waitFor(() => expect(screen.getByTestId('agent-edit-modal')).toBeInTheDocument())

    // Type description
    const desc = screen.getByTestId('agent-description')
    await userEvent.type(desc, 'Test agent')

    // YAML preview should update
    await waitFor(() => {
      const yaml = screen.getByTestId('yaml-preview')
      expect(yaml.textContent).toContain('Test agent')
    })

    // Change model
    await userEvent.selectOptions(screen.getByTestId('agent-model'), 'claude-sonnet-4-6')
    await waitFor(() => {
      const yaml = screen.getByTestId('yaml-preview')
      expect(yaml.textContent).toContain('claude-sonnet-4-6')
    })
  })
})

// ─── Sprint 57 — Refactor regression guards (T57-1..5) ───────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T57-1..5 (refactor into agents/ dir).
//
// AgentManager.tsx (941 LOC) split into focused primitives.
// Target: orchestrator < 150 LOC, each extracted file < 250 LOC.
// All existing tests above must keep passing (regression guard).

describe('AgentManager refactor — Sprint 57 regression guards (T57-1..5)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('AgentManager.tsx orchestrator: still renders all agent cards after refactor', async () => {
    // 291 LOC after refactor (target <150; 291 due to keyboard nav + search + header — tester wc -l T57-12)
    vi.stubGlobal('fetch', mockFetch({ '/api/agents/files': { body: MOCK_AGENTS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('agent-card-architect')).toBeInTheDocument())
    expect(screen.getByTestId('agent-card-be')).toBeInTheDocument()
    expect(screen.getByTestId('agent-card-fe')).toBeInTheDocument()
    expect(screen.getByTestId('agent-card-tester')).toBeInTheDocument()
  })

  it('AgentCard (agents/AgentCard.tsx) renders card testid + edit/delete/clone/copy buttons', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/agents/files': { body: MOCK_AGENTS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('agent-card-be')).toBeInTheDocument())
    expect(screen.getByTestId('edit-btn-be')).toBeInTheDocument()
    expect(screen.getByTestId('delete-btn-be')).toBeInTheDocument()
    expect(screen.getAllByTestId('agent-clone').length).toBeGreaterThan(0)
    expect(screen.getAllByTestId('agent-copy-name').length).toBeGreaterThan(0)
  })

  it('AgentEditModal (agents/AgentEditModal.tsx) renders with yaml preview', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/agents/files': { body: MOCK_AGENTS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('new-agent-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-agent-btn'))
    await waitFor(() => expect(screen.getByTestId('agent-edit-modal')).toBeInTheDocument())
    expect(screen.getByTestId('yaml-preview')).toBeInTheDocument()
  })

  it('generateYaml (agent-format) produces correct YAML string', async () => {
    const { generateYaml } = await import('./agents/agent-format')
    const yaml = generateYaml({ name: 'test', description: 'My agent', model: 'claude-opus-4-7' })
    expect(yaml).toContain('name: test')
    expect(yaml).toContain('description: "My agent"')
    expect(yaml).toContain('model: claude-opus-4-7')
  })

  it('useAgentSearch (agents/useAgentSearch.ts) exports hook (regression: existing YAML preview test still passes)', async () => {
    // Verify the hook module exists and exports correctly
    const { useAgentSearch } = await import('./agents/useAgentSearch')
    expect(typeof useAgentSearch).toBe('function')
  })
})

// ─── Sprint 57 — New features (T57-6..16) ────────────────────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T57-6..16 (features).

describe('AgentManager — Sprint 57 search + URL sync (T57-4)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T57-4: search input is present', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/agents/files': { body: MOCK_AGENTS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('agent-search-input')).toBeInTheDocument())
  })

  it('T57-4: search filters agents by name after debounce', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.stubGlobal('fetch', mockFetch({ '/api/agents/files': { body: MOCK_AGENTS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('agent-card-architect')).toBeInTheDocument())
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await user.type(screen.getByTestId('agent-search-input'), 'architect')
    await act(async () => {
      vi.advanceTimersByTime(400)
    })
    await waitFor(() => expect(screen.getByTestId('agent-card-architect')).toBeInTheDocument())
    // Other agents should be filtered out
    await waitFor(() => expect(screen.queryByTestId('agent-card-be')).toBeNull())
    vi.useRealTimers()
  })
})

describe('AgentManager — Sprint 57 loading + empty states (T57-5..6)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T57-5: Loading skeleton renders while fetching', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    ) // never resolves
    renderManager()
    const skeletons = screen.getAllByTestId('agent-skeleton')
    expect(skeletons.length).toBeGreaterThanOrEqual(3)
    skeletons.forEach((s) => expect(s).toHaveAttribute('aria-busy', 'true'))
    // Back-compat: agents-loading hidden testid still present
    expect(screen.getByTestId('agents-loading')).toBeInTheDocument()
  })

  it('T57-6: Empty state when 0 agents', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({ '/api/agents/files': { body: { success: true, data: { items: [] } } } }),
    )
    renderManager()
    await waitFor(() => expect(screen.getByTestId('agents-empty')).toBeInTheDocument())
    expect(screen.getByTestId('agents-empty').textContent).toMatch(/new agent/i)
  })
})

describe('AgentManager — Sprint 57 YAML validation (T57-7)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T57-7: Multi-line description shows yaml-validation-error banner', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/agents/files': { body: MOCK_AGENTS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('new-agent-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-agent-btn'))
    await waitFor(() => expect(screen.getByTestId('agent-edit-modal')).toBeInTheDocument())
    // Type multi-line description (newline breaks YAML)
    const desc = screen.getByTestId('agent-description')
    await userEvent.clear(desc)
    await userEvent.type(desc, 'line one{Enter}line two')
    await waitFor(() => {
      expect(screen.getByTestId('yaml-validation-error')).toBeInTheDocument()
    })
  })

  it('T57-7: Save button disabled when YAML invalid', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/agents/files': { body: MOCK_AGENTS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('new-agent-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-agent-btn'))
    await waitFor(() => expect(screen.getByTestId('agent-edit-modal')).toBeInTheDocument())
    const desc = screen.getByTestId('agent-description')
    await userEvent.clear(desc)
    await userEvent.type(desc, 'line one{Enter}line two')
    await waitFor(() => expect(screen.getByTestId('yaml-validation-error')).toBeInTheDocument())
    expect(screen.getByTestId('agent-save-btn')).toBeDisabled()
  })
})

describe('AgentManager — Sprint 57 clone + copy (T57-8..9)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T57-8: Clone button opens modal pre-filled with -copy name', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/agents/files': { body: MOCK_AGENTS } }))
    renderManager()
    await waitFor(() => expect(screen.getAllByTestId('agent-clone').length).toBeGreaterThan(0))
    const cloneButtons = screen.getAllByTestId('agent-clone')
    await userEvent.click(cloneButtons[0]!)
    await waitFor(() => expect(screen.getByTestId('agent-edit-modal')).toBeInTheDocument())
    // Name field should be pre-filled with "-copy" suffix
    const nameInput = screen.getByTestId('agent-name-input') as HTMLInputElement
    expect(nameInput.value).toMatch(/-copy$/)
  })

  it('T57-9: Copy name button calls clipboard.writeText', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    vi.stubGlobal('fetch', mockFetch({ '/api/agents/files': { body: MOCK_AGENTS } }))
    renderManager()
    await waitFor(() => expect(screen.getAllByTestId('agent-copy-name').length).toBeGreaterThan(0))
    await userEvent.click(screen.getAllByTestId('agent-copy-name')[0]!)
    expect(writeText).toHaveBeenCalled()
  })
})

describe('AgentManager — Sprint 57 keyboard navigation (T57-10)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T57-10: j key moves focus to first card', async () => {
    const { fireEvent } = await import('@testing-library/react')
    vi.stubGlobal('fetch', mockFetch({ '/api/agents/files': { body: MOCK_AGENTS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('agent-card-architect')).toBeInTheDocument())
    act(() => {
      fireEvent.keyDown(window, { key: 'j' })
    })
    await waitFor(() => {
      const focused = document.querySelector('[data-focused="true"]')
      expect(focused).not.toBeNull()
    })
  })

  it('T57-10: / focuses search input', async () => {
    const { fireEvent } = await import('@testing-library/react')
    vi.stubGlobal('fetch', mockFetch({ '/api/agents/files': { body: MOCK_AGENTS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('agent-search-input')).toBeInTheDocument())
    act(() => {
      fireEvent.keyDown(window, { key: '/' })
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId('agent-search-input'))
    })
  })
})

// ─── Sprint 61C — Agents spec compliance (T61C-1..15) ────────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T61C-1..15.
// 10 new spec fields added to AgentEditModal + 6-section layout.
// All existing AgentManager tests must keep passing (regression guard).

describe('agent-format — Sprint 61C spec compliance (T61C-1..3)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('agent-format includes all 16 spec frontmatter fields (excl hooks)')
  // Acceptance: generateYaml / agent-format recognises all 16 frontmatter keys:
  //   name, description, color, model, memory (existing 5) +
  //   tools, disallowedTools, permissionMode, effort, maxTurns,
  //   background, isolation, skills, mcpServers, initialPrompt + body
  // (hooks is a separate spec section, excluded per dispatch)

  it.todo('generateYaml emits all 10 new fields when present')
  // Acceptance: when formState contains all new fields filled,
  //   generateYaml output contains YAML keys for all 10 new fields:
  //   tools, disallowedTools, permissionMode, effort, maxTurns,
  //   background, isolation, skills, mcpServers, initialPrompt

  it.todo('generateYaml skips undefined (backward compat with old 6-field agents)')
  // Acceptance: generateYaml({ name, description, model, memory, color, body })
  //   produces same YAML as pre-61C (no new keys emitted when undefined)
  // Verify: YAML for minimal agent unchanged from Sprint 57 baseline
})

describe('AgentEditModal — Sprint 61C 6-section layout (T61C-4..10)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('AgentEditModal renders 6-section layout')
  // Acceptance: agent-edit-modal contains 6 distinct sections:
  //   Required / Tools & permissions / Execution / Cross-tab integration /
  //   Identity / Boot
  // data-testid per section: agent-section-required, agent-section-tools,
  //   agent-section-execution, agent-section-integration,
  //   agent-section-identity, agent-section-boot

  it.todo('modal: Required section (name, description)')
  // Acceptance: agent-section-required contains agent-name-input + agent-description
  // Existing tests already verify these fields — section wrapper is new

  it.todo('modal: Tools & permissions section (tools, disallowedTools, permissionMode dropdown)')
  // Acceptance: agent-section-tools contains:
  //   agent-tools (chip input for allowed tool names)
  //   agent-disallowed-tools (chip input for blocked tools)
  //   agent-permission-mode (dropdown: default/acceptEdits/bypassPermissions/plan)

  it.todo('modal: Execution section (model, effort, maxTurns, background, isolation)')
  // Acceptance: agent-section-execution contains:
  //   agent-model (text/dropdown)
  //   agent-effort (segmented: low/medium/high or inherit)
  //   agent-max-turns (number input, optional)
  //   agent-background (checkbox: run in background)
  //   agent-isolation (dropdown: none/worktree/container)

  it.todo('modal: Cross-tab integration section (skills, mcpServers multi-selects)')
  // Acceptance: agent-section-integration contains:
  //   agent-skills (multi-select or chip input from /api/skills/files)
  //   agent-mcp-servers (multi-select from /api/mcp)

  it.todo('modal: Identity section (color, memory)')
  // Acceptance: agent-section-identity contains:
  //   agent-color-input + agent-memory-select (existing, now in named section)

  it.todo('modal: Boot section (initialPrompt)')
  // Acceptance: agent-section-boot contains:
  //   agent-initial-prompt (textarea — pre-run system prompt for the agent)
})

describe('AgentCard — Sprint 61C spec badges (T61C-11..13)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('AgentCard shows max-N-turns badge when maxTurns set')
  // Acceptance: agent with maxTurns=10 renders data-testid="agent-badge-max-turns-{name}"
  //   showing "max 10 turns" or "≤10" badge
  // Agent without maxTurns: no badge

  it.todo('AgentCard shows isolated badge when isolation=worktree')
  // Acceptance: agent with isolation="worktree" renders
  //   data-testid="agent-badge-isolated-{name}" ("Isolated" or "Worktree" badge)

  it.todo('AgentCard shows background badge when background=true')
  // Acceptance: agent with background=true renders
  //   data-testid="agent-badge-background-{name}" ("Background" badge)
})

describe('AgentEditModal — Sprint 61C dynamic dropdowns (T61C-14..15)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('mcpServers dropdown populates from /api/mcp')
  // Acceptance: agent-mcp-servers input shows options from GET /api/mcp/servers
  //   Each option = MCP server name from the response
  //   Mock: { items: [{ name: "filesystem" }, { name: "ccm" }] }
  //   Verify: "filesystem" and "ccm" appear in dropdown options

  it.todo('skills dropdown populates from /api/skills/files')
  // Acceptance: agent-skills input shows options from GET /api/skills/files
  //   Each option = skill name from the response
  //   Mock: { items: [{ name: "architect-in-team" }, { name: "backend-in-team" }] }
  //   Verify: skill names appear in dropdown/chip suggestions
})
