/**
 * Sprint 23 T23-4 — StatusLineConfig.tsx vitest (Gate 2 implementation).
 *
 * Pre-scaffolded by tester (Gate 0, 2026-05-02). Gate 2 impl filled by FE.
 *
 * Route: /status-line
 * Component: StatusLineConfig — configure statusLine field in settings.json
 *
 * Key design (simpler than Sprint 22 PluginsManager — single object, not a list):
 *   - Type radio: 'command' | 'none'
 *   - Command input (visible when type=command)
 *   - Preset select: fills command with 'npx -y ccstatusline@latest'
 *   - Padding input: integer 0-100
 *   - Save button → PUT /api/status-line/:scope
 *
 * Real fixture: ~/.claude/settings.json has
 *   statusLine: { type: 'command', command: 'npx -y ccstatusline@latest', padding: 0 }
 *
 * API shape:
 *   GET /api/status-line?scope=user
 *   PUT /api/status-line/:scope  body:{type:'command'|'none', command?:string, padding?:number}
 *   DELETE /api/status-line/:scope
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CommandRegistryProvider } from '../context/CommandRegistryContext'
import { setAuthToken, clearAuthToken } from '../api/client'
import { StatusLineConfig } from './StatusLineConfig'

const MOCK_CONFIG_COMMAND = {
  success: true,
  data: {
    scope: 'user',
    config: { type: 'command', command: 'npx -y ccstatusline@latest', padding: 0 },
  },
}

const MOCK_CONFIG_NONE = {
  success: true,
  data: { scope: 'user', config: { type: 'none' } },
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

function renderPage(qc?: QueryClient) {
  const client = qc ?? makeQC()
  return render(
    <QueryClientProvider client={client}>
      <CommandRegistryProvider>
        <MemoryRouter initialEntries={['/status-line']}>
          <Routes>
            <Route path="/status-line" element={<StatusLineConfig />} />
          </Routes>
        </MemoryRouter>
      </CommandRegistryProvider>
    </QueryClientProvider>,
  )
}

describe('StatusLineConfig — type radio toggle', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('switching type radio from "command" to "none" hides command input; switching back reveals it', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/status-line': { body: MOCK_CONFIG_COMMAND } }))
    renderPage()
    await waitFor(() => expect(screen.getByTestId('type-radio-command')).toBeInTheDocument())

    // Initially type=command → command input visible
    expect(screen.getByTestId('command-input')).toBeInTheDocument()
    expect(screen.queryByTestId('none-message')).not.toBeInTheDocument()

    // Switch to none → command input hidden, none message visible
    await userEvent.click(screen.getByTestId('type-radio-none'))
    await waitFor(() => {
      expect(screen.queryByTestId('command-input')).not.toBeInTheDocument()
      expect(screen.getByTestId('none-message')).toBeInTheDocument()
    })

    // Switch back to command → command input reappears
    await userEvent.click(screen.getByTestId('type-radio-command'))
    await waitFor(() => {
      expect(screen.getByTestId('command-input')).toBeInTheDocument()
      expect(screen.queryByTestId('none-message')).not.toBeInTheDocument()
    })
  })
})

describe('StatusLineConfig — preset button', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('clicking ccstatusline preset button fills command input with "npx -y ccstatusline@latest"', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/status-line': { body: MOCK_CONFIG_NONE } }))
    renderPage()
    // Start from none → switch to command (command will be empty)
    await waitFor(() => expect(screen.getByTestId('type-radio-command')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('type-radio-command'))
    await waitFor(() => expect(screen.getByTestId('command-input')).toBeInTheDocument())

    // Clear command input first
    await userEvent.tripleClick(screen.getByTestId('command-input'))
    await userEvent.keyboard('[Backspace]')
    expect((screen.getByTestId('command-input') as HTMLInputElement).value).toBe('')

    // Select the ccstatusline preset
    await userEvent.selectOptions(screen.getByTestId('preset-select'), 'ccstatusline (recommended)')
    await waitFor(() => {
      const input = screen.getByTestId('command-input') as HTMLInputElement
      expect(input.value).toBe('npx -y ccstatusline@latest')
    })
  })
})

describe('StatusLineConfig — padding input', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('padding input rejects values outside 0-100 range (clamp or validation error)', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/status-line': { body: MOCK_CONFIG_COMMAND } }))
    renderPage()
    await waitFor(() => expect(screen.getByTestId('padding-input')).toBeInTheDocument())

    const padInput = screen.getByTestId('padding-input') as HTMLInputElement

    // Type a value above 100 → clamped to 100
    await userEvent.tripleClick(padInput)
    await userEvent.type(padInput, '200')
    await waitFor(() => {
      expect(parseInt(padInput.value, 10)).toBeLessThanOrEqual(100)
    })

    // Type a negative value → clamped to 0
    await userEvent.tripleClick(padInput)
    await userEvent.type(padInput, '-5')
    await waitFor(() => {
      const v = parseInt(padInput.value, 10)
      expect(v).toBeGreaterThanOrEqual(0)
    })
  })
})

describe('StatusLineConfig — Save interaction', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('clicking Save fires PUT /api/status-line/:scope with correct {type, command, padding}', async () => {
    const fetchSpy = mockFetch({
      '/api/status-line': { body: MOCK_CONFIG_COMMAND },
      'PUT:/api/status-line/user': {
        body: {
          success: true,
          data: { type: 'command', command: 'npx -y ccstatusline@latest', padding: 0 },
        },
      },
    })
    vi.stubGlobal('fetch', fetchSpy)
    renderPage()
    await waitFor(() => expect(screen.getByTestId('save-btn')).toBeInTheDocument())

    // Click save
    await userEvent.click(screen.getByTestId('save-btn'))

    // Verify PUT was called on /api/status-line/user
    await waitFor(() => {
      const puts = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
        (args) => String(args[0]).includes('/api/status-line/user') && args[1]?.method === 'PUT',
      )
      expect(puts.length).toBeGreaterThanOrEqual(1)
    })

    // Verify PUT body
    const putCall = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).find(
      (args) => String(args[0]).includes('/api/status-line/user') && args[1]?.method === 'PUT',
    )
    expect(putCall).toBeTruthy()
    const body = JSON.parse(putCall![1]!.body as string) as {
      type: string
      command: string
      padding: number
    }
    expect(body.type).toBe('command')
    expect(body.command).toBe('npx -y ccstatusline@latest')
    expect(body.padding).toBe(0)
  })
})

// ─── Sprint 64 — StatusLine refactor + presets + live preview (T64-1..11) ─────
//
// Pre-scaffolded 2026-05-06. FE implements T64-1..11.
// StatusLineConfig.tsx refactored + presets + live preview feature.
// All existing StatusLineConfig tests must keep passing (regression guard).

describe('StatusLineConfig refactor — Sprint 64 (T64-1..5)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('StatusLineConfig.tsx orchestrator < 200 LOC after refactor')
  // Acceptance: wc -l packages/.../StatusLineConfig.tsx ≤ 200
  // Tester verifies with wc -l in T64-8 full verify.

  it.todo('CommandEditor primitive in dedicated file')
  // Acceptance: pages/status-line/CommandEditor.tsx (or similar) exports CommandEditor
  // Renders the command textarea + shell options + padding input
  // data-testid="command-editor" or "statusline-command-input"

  it.todo('PresetsList primitive in dedicated file')
  // Acceptance: pages/status-line/PresetsList.tsx exports PresetsList
  // Renders data-testid="presets-list" with preset cards/buttons

  it.todo('PreviewCard primitive in dedicated file')
  // Acceptance: pages/status-line/PreviewCard.tsx exports PreviewCard
  // Renders live preview output, stdin JSON fields inline help
  // data-testid="preview-card"

  it.todo('statusline-presets has at least 4 presets')
  // Acceptance: statusline-presets.ts (or presets data) exports ≥4 presets
  // Each preset has: { id, name, description, command }
  // Examples: ccstatusline, custom git, token counter, minimal
})

describe('StatusLineConfig features — Sprint 64 (T64-6..11)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('type=none disables command field')
  // Acceptance: when type radio = "none" selected,
  //   data-testid="statusline-command-input" is disabled or hidden
  //   JSON preview shows { "statusLine": { "type": "none" } }

  it.todo('preset click loads command')
  // Acceptance: clicking a preset card loads its command into the command input
  //   data-testid="preset-{id}-btn" click → command input value = preset.command
  //   If command input is empty: loads immediately without confirmation

  it.todo('preset click confirms before overwriting different command')
  // Acceptance: if command input already has a non-empty DIFFERENT value,
  //   clicking a preset shows confirm dialog before overwriting
  //   Cancel → command unchanged; Confirm → command = preset.command

  it.todo('live preview shows output for mock JSON')
  // Acceptance: data-testid="preview-card" renders a simulated status line output
  //   when command is set — shows what the status line would look like
  //   (may use a static mock/template, not actual command execution)

  it.todo('inline help lists stdin JSON fields')
  // Acceptance: PreviewCard or CommandEditor shows a reference list of
  //   stdin JSON fields available to the command:
  //   { session_id, project, git_branch, model, tokens, cost, ... }
  //   data-testid="stdin-fields-help" or similar reference section

  it.todo('save persists to settings.json')
  // Acceptance: clicking Save calls PUT /api/settings with
  //   body containing statusLine.type + statusLine.command
  //   Existing test "Save button triggers exactly 1 PUT" already covers this pattern
  //   This todo verifies the Sprint 64 refactored Save still fires correctly
})
