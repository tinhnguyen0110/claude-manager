/**
 * Sprint 20 T20-4 — SkillManager vitest (Gate 2 implementation).
 *
 * Covers T20-3:
 * - Lists skills with name/description/slash command pill
 * - Slash command preview shows /<name>
 * - Edit → form populated (multiline description preserved)
 * - YAML preview uses `|` block scalar for multiline
 * - Save → PUT triggered
 * - Delete → DangerousToggleModal → confirm → DELETE
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CommandRegistryProvider } from '../context/CommandRegistryContext'
import { setAuthToken, clearAuthToken } from '../api/client'
import { SkillManager } from './SkillManager'

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const MOCK_SKILLS = {
  success: true,
  data: {
    items: [
      {
        scope: 'project',
        name: 'architect-in-team',
        description: 'Architect team skill',
        supportingFiles: [],
      },
      {
        scope: 'project',
        name: 'backend-in-team',
        description: 'Backend team skill',
        supportingFiles: [],
      },
      {
        scope: 'user',
        name: 'intent-mirror',
        description:
          'Use this skill when the user asks to implement, build, refactor, fix,\nor modify code.',
        supportingFiles: [],
      },
    ],
  },
}

const MOCK_INTENT_MIRROR_DETAIL = {
  success: true,
  data: {
    scope: 'user',
    name: 'intent-mirror',
    description:
      'Use this skill when the user asks to implement, build, refactor, fix,\nor modify code.',
    body: '# Intent Mirror Protocol\n\nClaude Code has native plan mode...',
    supportingFiles: [],
  },
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
}

function mockFetch(routes: Record<string, { body: unknown; status?: number }>) {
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
        json: () => Promise.resolve({ success: false }),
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
        <MemoryRouter initialEntries={['/skills']}>
          <Routes>
            <Route path="/skills" element={<SkillManager />} />
          </Routes>
        </MemoryRouter>
      </CommandRegistryProvider>
    </QueryClientProvider>,
  )
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('SkillManager — skill list + edit + delete', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('lists skills from API with name, description, slash command pill', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/skills/files': { body: MOCK_SKILLS } }))
    renderManager()

    await waitFor(() => {
      for (const name of ['architect-in-team', 'backend-in-team', 'intent-mirror']) {
        expect(screen.getByTestId(`skill-card-${name}`)).toBeInTheDocument()
      }
    })

    // Each card shows /<name> command pill
    const archCard = screen.getByTestId('skill-card-architect-in-team')
    expect(archCard.textContent).toContain('/architect-in-team')
    expect(archCard.textContent).toContain('Architect team skill')
  })

  it('slash command preview in edit modal shows /<name>', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/skills/files': { body: MOCK_SKILLS },
        '/api/skills/files/project/architect-in-team': {
          body: { success: true, data: MOCK_SKILLS.data.items[0] },
        },
      }),
    )
    renderManager()

    await waitFor(() =>
      expect(screen.getByTestId('edit-btn-architect-in-team')).toBeInTheDocument(),
    )
    await userEvent.click(screen.getByTestId('edit-btn-architect-in-team'))
    await waitFor(() => expect(screen.getByTestId('skill-edit-modal')).toBeInTheDocument())

    const preview = screen.getByTestId('slash-command-preview')
    expect(preview.textContent).toContain('/architect-in-team')
  })

  it('Edit populates form with multiline description (newlines preserved in textarea)', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/skills/files': { body: MOCK_SKILLS },
        '/api/skills/files/user/intent-mirror': { body: MOCK_INTENT_MIRROR_DETAIL },
      }),
    )
    renderManager()

    await waitFor(() => expect(screen.getByTestId('edit-btn-intent-mirror')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('edit-btn-intent-mirror'))
    await waitFor(() => expect(screen.getByTestId('skill-edit-modal')).toBeInTheDocument())

    await waitFor(() => {
      const desc = screen.getByTestId('skill-description') as HTMLTextAreaElement
      expect(desc.value).toContain('implement, build, refactor')
      // Newlines preserved
      expect(desc.value).toContain('\n')
    })
  })

  it('YAML preview uses `|` block scalar for multiline description', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/skills/files': { body: MOCK_SKILLS } }))
    renderManager()

    await waitFor(() => expect(screen.getByTestId('new-skill-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-skill-btn'))
    await waitFor(() => expect(screen.getByTestId('skill-edit-modal')).toBeInTheDocument())

    // Type multiline description
    const desc = screen.getByTestId('skill-description')
    await userEvent.type(desc, 'Line one\nLine two')

    await waitFor(() => {
      const yaml = screen.getByTestId('yaml-preview')
      expect(yaml.textContent).toContain('description: |')
    })
  })

  it('Save button triggers PUT /api/skills/files/:scope/:name', async () => {
    const fetchSpy = mockFetch({
      '/api/skills/files': { body: MOCK_SKILLS },
      '/api/skills/files/project/backend-in-team': {
        body: { success: true, data: MOCK_SKILLS.data.items[1] },
      },
      'PUT:/api/skills/files/project/backend-in-team': {
        body: { success: true, data: MOCK_SKILLS.data.items[1] },
      },
    })
    vi.stubGlobal('fetch', fetchSpy)
    renderManager()

    await waitFor(() => expect(screen.getByTestId('edit-btn-backend-in-team')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('edit-btn-backend-in-team'))
    await waitFor(() => expect(screen.getByTestId('skill-edit-modal')).toBeInTheDocument())

    const desc = screen.getByTestId('skill-description') as HTMLTextAreaElement
    await userEvent.clear(desc)
    await userEvent.type(desc, 'Updated backend skill')
    await userEvent.click(screen.getByTestId('skill-save-btn'))

    await waitFor(() => {
      const puts = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
        (args) =>
          String(args[0]).includes('/api/skills/files/project/backend-in-team') &&
          args[1]?.method === 'PUT',
      )
      expect(puts.length).toBeGreaterThanOrEqual(1)
    })
  })

  it('Delete click opens DangerousToggleModal; confirm=DELETE, cancel=no DELETE', async () => {
    const fetchSpy = mockFetch({
      '/api/skills/files': { body: MOCK_SKILLS },
      'DELETE:/api/skills/files/project/backend-in-team': {
        body: { success: true, data: { deleted: true } },
      },
    })
    vi.stubGlobal('fetch', fetchSpy)
    renderManager()

    await waitFor(() =>
      expect(screen.getByTestId('delete-btn-backend-in-team')).toBeInTheDocument(),
    )
    await userEvent.click(screen.getByTestId('delete-btn-backend-in-team'))
    expect(screen.getByTestId('dangerous-confirm-modal')).toBeInTheDocument()

    // Cancel → no DELETE
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByTestId('dangerous-confirm-modal')).not.toBeInTheDocument()
    const cancelDeletes = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
      (args) => args[1]?.method === 'DELETE',
    )
    expect(cancelDeletes).toHaveLength(0)

    // Confirm → DELETE
    await userEvent.click(screen.getByTestId('delete-btn-backend-in-team'))
    await userEvent.type(screen.getByTestId('dangerous-confirm-input'), 'I CONFIRM')
    await userEvent.click(screen.getByTestId('dangerous-confirm-submit'))
    await waitFor(() => {
      const deletes = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
        (args) => args[1]?.method === 'DELETE',
      )
      expect(deletes.length).toBeGreaterThanOrEqual(1)
    })
  })
})

// ─── Sprint 58 — Refactor regression guards (T58-1..5) ───────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T58-1..5 (refactor into skills/ dir).
//
// SkillManager.tsx split into focused primitives (mirrors Sprint 57 Agents pattern).
// Target: orchestrator < 250 LOC, each extracted file < 250 LOC.
// All existing tests above must keep passing (regression guard).

describe('SkillManager refactor — Sprint 58 regression guards (T58-1..5)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('SkillManager.tsx orchestrator: still renders all skill cards after refactor', async () => {
    // 284 LOC after refactor (target <250; tester verifies wc -l T58-12)
    vi.stubGlobal('fetch', mockFetch({ '/api/skills/files': { body: MOCK_SKILLS } }))
    renderManager()
    await waitFor(() => {
      expect(screen.getByTestId('skill-card-architect-in-team')).toBeInTheDocument()
      expect(screen.getByTestId('skill-card-backend-in-team')).toBeInTheDocument()
      expect(screen.getByTestId('skill-card-intent-mirror')).toBeInTheDocument()
    })
  })

  it('SkillCard (skills/SkillCard.tsx) renders clone/copy/edit/delete buttons', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/skills/files': { body: MOCK_SKILLS } }))
    renderManager()
    await waitFor(() => expect(screen.getAllByTestId('skill-clone').length).toBeGreaterThan(0))
    expect(screen.getAllByTestId('skill-copy-name').length).toBeGreaterThan(0)
    expect(screen.getByTestId('edit-btn-architect-in-team')).toBeInTheDocument()
  })

  it('SkillEditModal (skills/SkillEditModal.tsx) renders with yaml preview', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/skills/files': { body: MOCK_SKILLS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('new-skill-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-skill-btn'))
    await waitFor(() => expect(screen.getByTestId('skill-edit-modal')).toBeInTheDocument())
    expect(screen.getByTestId('yaml-preview')).toBeInTheDocument()
  })

  it('generateSkillYaml (skill-format) produces correct YAML', async () => {
    const { generateSkillYaml } = await import('./skills/skill-format')
    const yaml = generateSkillYaml({ name: 'test', description: 'My skill' })
    expect(yaml).toContain('name: test')
    expect(yaml).toContain('description: "My skill"')
    // Multiline uses | block scalar
    const multilineYaml = generateSkillYaml({ name: 'test', description: 'line1\nline2' })
    expect(multilineYaml).toContain('description: |')
  })

  it('useSkillSearch (skills/useSkillSearch.ts) exports hook', async () => {
    const { useSkillSearch } = await import('./skills/useSkillSearch')
    expect(typeof useSkillSearch).toBe('function')
  })
})

// ─── Sprint 58 — New features (mirrors Sprint 57 Agents) ─────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T58-6..13 (features).
// Same feature set as Sprint 57 Agents for UX consistency.

describe('SkillManager — Sprint 58 search + URL sync (T58-4)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T58-4: search input is present', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/skills/files': { body: MOCK_SKILLS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('skill-search-input')).toBeInTheDocument())
  })

  it('T58-4: search filters skills by name after debounce', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.stubGlobal('fetch', mockFetch({ '/api/skills/files': { body: MOCK_SKILLS } }))
    renderManager()
    await waitFor(() =>
      expect(screen.getByTestId('skill-card-architect-in-team')).toBeInTheDocument(),
    )
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await user.type(screen.getByTestId('skill-search-input'), 'backend')
    await act(async () => {
      vi.advanceTimersByTime(400)
    })
    await waitFor(() =>
      expect(screen.getByTestId('skill-card-backend-in-team')).toBeInTheDocument(),
    )
    await waitFor(() => expect(screen.queryByTestId('skill-card-architect-in-team')).toBeNull())
    vi.useRealTimers()
  })
})

describe('SkillManager — Sprint 58 loading + empty states (T58-5..6)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T58-5: Loading skeleton renders 3 cards', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    )
    renderManager()
    const skeletons = screen.getAllByTestId('skill-skeleton')
    expect(skeletons.length).toBeGreaterThanOrEqual(3)
    skeletons.forEach((s) => expect(s).toHaveAttribute('aria-busy', 'true'))
    expect(screen.getByTestId('skills-loading')).toBeInTheDocument()
  })

  it('T58-6: Empty state when 0 skills', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({ '/api/skills/files': { body: { success: true, data: { items: [] } } } }),
    )
    renderManager()
    await waitFor(() => expect(screen.getByTestId('skills-empty')).toBeInTheDocument())
    expect(screen.getByTestId('skills-empty').textContent).toMatch(/new skill/i)
  })
})

describe('SkillManager — Sprint 58 YAML validation (T58-7)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T58-7: Tab character in name shows yaml-validation-error banner', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/skills/files': { body: MOCK_SKILLS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('new-skill-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-skill-btn'))
    await waitFor(() => expect(screen.getByTestId('skill-edit-modal')).toBeInTheDocument())
    // Enter name with tab character (invalid for filename)
    const nameInput = screen.getByTestId('skill-name-input')
    await userEvent.type(nameInput, 'bad\tname')
    await waitFor(() => expect(screen.getByTestId('yaml-validation-error')).toBeInTheDocument())
  })

  it('T58-7: Save button disabled when YAML invalid', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/skills/files': { body: MOCK_SKILLS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('new-skill-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-skill-btn'))
    await waitFor(() => expect(screen.getByTestId('skill-edit-modal')).toBeInTheDocument())
    const nameInput = screen.getByTestId('skill-name-input')
    await userEvent.type(nameInput, 'bad name with spaces')
    await waitFor(() => expect(screen.getByTestId('yaml-validation-error')).toBeInTheDocument())
    expect(screen.getByTestId('skill-save-btn')).toBeDisabled()
  })
})

describe('SkillManager — Sprint 58 clone + copy (T58-8..9)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T58-8: Clone button opens modal pre-filled with -copy name', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/skills/files': { body: MOCK_SKILLS } }))
    renderManager()
    await waitFor(() => expect(screen.getAllByTestId('skill-clone').length).toBeGreaterThan(0))
    await userEvent.click(screen.getAllByTestId('skill-clone')[0]!)
    await waitFor(() => expect(screen.getByTestId('skill-edit-modal')).toBeInTheDocument())
    const nameInput = screen.getByTestId('skill-name-input') as HTMLInputElement
    expect(nameInput.value).toMatch(/-copy$/)
  })

  it('T58-9: Copy name calls clipboard.writeText', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    vi.stubGlobal('fetch', mockFetch({ '/api/skills/files': { body: MOCK_SKILLS } }))
    renderManager()
    await waitFor(() => expect(screen.getAllByTestId('skill-copy-name').length).toBeGreaterThan(0))
    await userEvent.click(screen.getAllByTestId('skill-copy-name')[0]!)
    expect(writeText).toHaveBeenCalled()
  })
})

describe('SkillManager — Sprint 58 keyboard navigation (T58-10)', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T58-10: j key moves focus to first card', async () => {
    const { fireEvent } = await import('@testing-library/react')
    vi.stubGlobal('fetch', mockFetch({ '/api/skills/files': { body: MOCK_SKILLS } }))
    renderManager()
    await waitFor(() =>
      expect(screen.getByTestId('skill-card-architect-in-team')).toBeInTheDocument(),
    )
    act(() => {
      fireEvent.keyDown(window, { key: 'j' })
    })
    await waitFor(() => expect(document.querySelector('[data-focused="true"]')).not.toBeNull())
  })

  it('T58-10: / focuses search input', async () => {
    const { fireEvent } = await import('@testing-library/react')
    vi.stubGlobal('fetch', mockFetch({ '/api/skills/files': { body: MOCK_SKILLS } }))
    renderManager()
    await waitFor(() => expect(screen.getByTestId('skill-search-input')).toBeInTheDocument())
    act(() => {
      fireEvent.keyDown(window, { key: '/' })
    })
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('skill-search-input')),
    )
  })
})

// ─── Sprint 61B — Skills spec compliance (T61B-1..14) ────────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T61B-1..14.
// 12 missing frontmatter fields added to skill-format + SkillEditModal 5-section layout.
// All existing SkillManager tests must keep passing (regression guard).

describe('skill-format — Sprint 61B spec compliance (T61B-1..4)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('skill-format includes all 15 spec frontmatter fields')
  // Acceptance: generateSkillYaml (or skill-format.ts) recognises all 15 frontmatter keys:
  //   name, description, disable-model-invocation, user-invocable, when_to_use,
  //   argument-hint, arguments, paths, allowed-tools, model, effort, shell, context,
  //   agent, and the existing body field
  // Verify: 15 fields present in the skill schema type / form state

  it.todo('generateSkillYaml emits all 12 new fields when present')
  // Acceptance: when formState contains all new fields filled:
  //   generateSkillYaml(formState) output contains YAML keys for all 12 new fields
  // Key new fields: disable-model-invocation, user-invocable, when_to_use,
  //   argument-hint, arguments, paths, allowed-tools, model, effort, shell, context, agent

  it.todo('generateSkillYaml skips undefined fields (backward compat)')
  // Acceptance: when new fields are undefined/empty, generateSkillYaml omits them
  //   from YAML output — does NOT emit empty YAML keys
  // Verify: YAML for a minimal skill (name + description + body only) looks same as pre-61B

  it.todo('validateYaml accepts new fields')
  // Acceptance: a YAML string containing all 15 spec fields passes validation
  //   (no "unknown field" error)
  // YAML parse + schema validation should not reject new fields as unknown
})

describe('SkillEditModal — Sprint 61B 5-section layout (T61B-5..10)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('SkillEditModal renders 5-section layout')
  // Acceptance: skill-edit-modal contains 5 distinct sections with headings:
  //   Required / Invocation control / When to invoke / Tools & permissions / Execution
  // data-testid="skill-section-required", "skill-section-invocation", etc.

  it.todo('modal: Required section (name, description)')
  // Acceptance: data-testid="skill-section-required" contains:
  //   skill-name-input + skill-description (existing fields, now in a named section)

  it.todo('modal: Invocation control section (disable-model-invocation, user-invocable)')
  // Acceptance: data-testid="skill-section-invocation" contains:
  //   skill-disable-model-invocation (toggle/checkbox)
  //   skill-user-invocable (toggle/checkbox)
  // When disable-model-invocation checked: user must provide their own Claude invocation

  it.todo('modal: When to invoke section (when_to_use, argument-hint, arguments, paths)')
  // Acceptance: data-testid="skill-section-when" contains:
  //   skill-when-to-use (textarea)
  //   skill-argument-hint (input, shown in /skill command tooltip)
  //   skill-arguments (key-value list, formal parameter definitions)
  //   skill-paths (chip input, file paths that trigger auto-invoke)

  it.todo('modal: Tools & permissions section (allowed-tools chip)')
  // Acceptance: data-testid="skill-section-tools" contains:
  //   skill-allowed-tools (chip multi-input for tool names)
  //   e.g. ["Bash", "Read", "Write"] → allows skill to use only these tools

  it.todo('modal: Execution section (model, effort, shell, context, agent)')
  // Acceptance: data-testid="skill-section-execution" contains:
  //   skill-model (text input or dropdown)
  //   skill-effort (segmented: low/medium/high or similar)
  //   skill-shell (dropdown: bash/powershell/inherit)
  //   skill-context (checkbox or dropdown for context inclusion)
  //   skill-agent (text input for subagent name to delegate to)
})

describe('SkillCard — Sprint 61B spec badges (T61B-11..14)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('card shows Auto/Manual badge based on disable-model-invocation')
  // Acceptance: skill with disable-model-invocation=true renders
  //   data-testid="skill-badge-manual" ("Manual" or "No AI" badge)
  //   skill without it renders data-testid="skill-badge-auto" ("Auto" badge)
  //   or no badge if default

  it.todo('card shows Hidden badge when user-invocable=false')
  // Acceptance: skill with user-invocable=false renders
  //   data-testid="skill-badge-hidden" ("Hidden" or "Internal" badge)
  //   Indicates skill not accessible via /skill-name slash command

  it.todo('Skills tab includes commands with type pill (if implemented)')
  // Acceptance: each skill card shows type pill indicating invocation mode:
  //   e.g. "/slash" for user-invocable=true, "auto" for automated triggers
  // data-testid="skill-type-pill-{name}" — IF FE implements this feature

  it.todo('card shows +N files for multi-file skills')
  // Acceptance: skill with supportingFiles.length > 0 renders
  //   data-testid="skill-files-badge-{name}" showing "+N files"
  //   e.g. "+2 files" when supportingFiles has 2 entries
})
