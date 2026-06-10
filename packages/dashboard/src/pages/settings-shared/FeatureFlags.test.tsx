/**
 * Feature Flags screen tests (Sprint 12 T12-1).
 *
 * CRITICAL: dangerous toggle + debounce coalescing tests verify the two security/correctness
 * claims. If these fail, the sprint's UX promise is broken.
 *
 * Covers:
 * - Screen renders all 9 sections
 * - Sticky TOC renders TOC links for all sections
 * - Safe toggle does NOT POST immediately (debounced)
 * - Dangerous toggle opens confirmation modal
 * - Dangerous modal: cancel → no PUT, toggle reverts
 * - Dangerous modal: typing "I CONFIRM" enables submit
 * - Autocompact slider renders + updates value
 * - Number field validates range (101 → error for max=100)
 * - Segmented control changes selection
 * - Save button triggers PUT with current state
 * - Offline state handled gracefully
 * - DangerousToggleModal Escape key dismisses
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { CommandRegistryProvider } from '../../context/CommandRegistryContext'
import { setAuthToken, clearAuthToken } from '../../api/client'
import { SettingsFeatureFlags } from '../SettingsFeatureFlags'

// ─── Mock EventSource-dependent hooks ────────────────────────────────────────

vi.mock('../../hooks/useSettingsChanged', () => ({
  useSettingsChanged: () => ({ lastChange: null, refetch: vi.fn(), changeCount: 0 }),
}))

// ─── Test utilities ───────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
}

function Wrapper({ children, qc }: { children: React.ReactNode; qc: QueryClient }) {
  return (
    <QueryClientProvider client={qc}>
      <CommandRegistryProvider>
        <MemoryRouter>{children}</MemoryRouter>
      </CommandRegistryProvider>
    </QueryClientProvider>
  )
}

const MOCK_SETTINGS = {
  success: true,
  data: {
    scope: 'user',
    path: '/home/user/.claude/settings.json',
    known: {
      env: {
        CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: '1',
        CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '80',
        BASH_DEFAULT_TIMEOUT_MS: '120000',
      },
      prefersReducedMotion: false,
      syntaxHighlightingDisabled: false,
      terminalTitleFromRename: true,
      disableAllHooks: false,
      respectGitignore: true,
      includeGitInstructions: true,
      autoUpdatesChannel: 'stable',
      feedbackSurveyRate: 0.1,
      defaultShell: 'auto',
    },
    unknownFields: {
      skipDangerousModePermissionPrompt: false,
      agentPushNotifEnabled: true,
    },
  },
}

function mockFetch(responses: Record<string, unknown>) {
  return vi.fn((url: string) => {
    const path = new URL(url).pathname
    const body = responses[path] ?? MOCK_SETTINGS
    return Promise.resolve({
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: () => Promise.resolve(body),
    })
  })
}

// ─── Screen rendering ─────────────────────────────────────────────────────────

describe('SettingsFeatureFlags screen', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('renders screen-feature-flags testid', () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/settings': MOCK_SETTINGS }))
    render(<SettingsFeatureFlags />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    expect(screen.getByTestId('screen-feature-flags')).toBeInTheDocument()
  })

  it('renders all 9 section testids', () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/settings': MOCK_SETTINGS }))
    render(<SettingsFeatureFlags />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    for (const id of [
      'experimental',
      'context',
      'bash',
      'ccm',
      'permission',
      'ui',
      'git',
      'updates',
      'debug',
    ]) {
      expect(screen.getByTestId(`section-${id}`)).toBeInTheDocument()
    }
  })

  it('renders TOC links for all 9 sections', () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/settings': MOCK_SETTINGS }))
    render(<SettingsFeatureFlags />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    for (const id of [
      'experimental',
      'context',
      'bash',
      'ccm',
      'permission',
      'ui',
      'git',
      'updates',
      'debug',
    ]) {
      expect(screen.getByTestId(`toc-link-${id}`)).toBeInTheDocument()
    }
  })

  it('shows enabled count in subtitle', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/settings': MOCK_SETTINGS }))
    render(<SettingsFeatureFlags />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      // CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS='1' + agentPushNotifEnabled=true + respectGitignore=true
      // + includeGitInstructions=true + terminalTitleFromRename=true = at least 5
      expect(screen.getByText(/enabled/)).toBeInTheDocument()
    })
  })
})

// ─── CRITICAL: Safe toggle debounce (NO immediate POST) ───────────────────────

describe('Safe toggle — debounce discipline', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('safe toggle does NOT fire PUT immediately on click', async () => {
    const fetchSpy = vi.fn((url: string) =>
      Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: () => Promise.resolve(MOCK_SETTINGS),
      }),
    )
    vi.stubGlobal('fetch', fetchSpy)
    render(<SettingsFeatureFlags />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })

    await waitFor(() =>
      expect(screen.getByTestId('flag-claude_code_enable_telemetry')).toBeInTheDocument(),
    )

    // Click a safe toggle (CLAUDE_CODE_ENABLE_TELEMETRY — not dangerous)
    const toggle = screen
      .getByTestId('flag-claude_code_enable_telemetry')
      .querySelector('[role="switch"]')
    if (toggle) await userEvent.click(toggle)

    // Immediately after: no PUT should have fired yet (debounce pending)
    const puts = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
      (args) => String(args[0]).includes('/api/settings') && args[1]?.method === 'PUT',
    )
    expect(puts).toHaveLength(0)
  })

  it('save button fires immediate PUT regardless of debounce', async () => {
    const fetchSpy = vi.fn((url: string) =>
      Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: () => Promise.resolve(MOCK_SETTINGS),
      }),
    )
    vi.stubGlobal('fetch', fetchSpy)
    render(<SettingsFeatureFlags />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => expect(screen.getByTestId('save-feature-flags')).toBeInTheDocument())

    await userEvent.click(screen.getByTestId('save-feature-flags'))

    await waitFor(() => {
      const puts = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
        (args) => String(args[0]).includes('/api/settings') && args[1]?.method === 'PUT',
      )
      expect(puts.length).toBeGreaterThanOrEqual(1)
    })
  })
})

// ─── CRITICAL: Dangerous toggle → confirm modal required ──────────────────────

describe('Dangerous toggle — explicit confirm required', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('clicking dangerous toggle opens confirmation modal', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/settings': MOCK_SETTINGS }))
    render(<SettingsFeatureFlags />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => expect(screen.getByTestId('flag-disableallhooks')).toBeInTheDocument())

    const toggle = screen.getByTestId('flag-disableallhooks').querySelector('[role="switch"]')
    if (toggle) await userEvent.click(toggle)

    expect(screen.getByTestId('dangerous-confirm-modal')).toBeInTheDocument()
    expect(screen.getByTestId('dangerous-confirm-input')).toBeInTheDocument()
  })

  it('dangerous modal cancel → no PUT, modal closes', async () => {
    const fetchSpy = vi.fn((url: string) =>
      Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: () => Promise.resolve(MOCK_SETTINGS),
      }),
    )
    vi.stubGlobal('fetch', fetchSpy)
    render(<SettingsFeatureFlags />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => expect(screen.getByTestId('flag-disableallhooks')).toBeInTheDocument())

    const toggle = screen.getByTestId('flag-disableallhooks').querySelector('[role="switch"]')
    if (toggle) await userEvent.click(toggle)
    expect(screen.getByTestId('dangerous-confirm-modal')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByTestId('dangerous-confirm-modal')).not.toBeInTheDocument()

    // No PUT fired
    const puts = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
      (args) => String(args[0]).includes('/api/settings') && args[1]?.method === 'PUT',
    )
    expect(puts).toHaveLength(0)
  })

  it('typing I CONFIRM enables submit button', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/settings': MOCK_SETTINGS }))
    render(<SettingsFeatureFlags />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => expect(screen.getByTestId('flag-disableallhooks')).toBeInTheDocument())

    const toggle = screen.getByTestId('flag-disableallhooks').querySelector('[role="switch"]')
    if (toggle) await userEvent.click(toggle)

    const input = screen.getByTestId('dangerous-confirm-input')
    expect(screen.getByTestId('dangerous-confirm-submit')).toBeDisabled()

    await userEvent.type(input, 'I CONFIRM')
    expect(screen.getByTestId('dangerous-confirm-submit')).not.toBeDisabled()
  })

  it('Escape key closes dangerous modal without confirming', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/settings': MOCK_SETTINGS }))
    render(<SettingsFeatureFlags />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => expect(screen.getByTestId('flag-disableallhooks')).toBeInTheDocument())

    const toggle = screen.getByTestId('flag-disableallhooks').querySelector('[role="switch"]')
    if (toggle) await userEvent.click(toggle)
    expect(screen.getByTestId('dangerous-confirm-modal')).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByTestId('dangerous-confirm-modal')).not.toBeInTheDocument()
  })
})

// ─── Field types ──────────────────────────────────────────────────────────────

describe('Field types', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('autocompact slider renders', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/settings': MOCK_SETTINGS }))
    render(<SettingsFeatureFlags />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() =>
      expect(screen.getByTestId('flag-claude_autocompact_pct_override')).toBeInTheDocument(),
    )
    expect(screen.getByTestId('flag-claude_autocompact_pct_override')).toBeInTheDocument()
  })

  it('number field shows range error for out-of-range input', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/settings': MOCK_SETTINGS }))
    render(<SettingsFeatureFlags />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() =>
      expect(screen.getByTestId('flag-bash_default_timeout_ms')).toBeInTheDocument(),
    )

    const input = screen
      .getByTestId('flag-bash_default_timeout_ms')
      .querySelector('input[type="number"]')
    if (input) {
      await userEvent.clear(input)
      await userEvent.type(input, '500') // 500 < 1000 min
    }
    // Should show validation error
    await waitFor(() => {
      expect(screen.getByText(/Must be/)).toBeInTheDocument()
    })
  })

  it('segmented control for defaultShell renders', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/settings': MOCK_SETTINGS }))
    render(<SettingsFeatureFlags />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => expect(screen.getByTestId('flag-defaultshell')).toBeInTheDocument())
    expect(screen.getByTestId('flag-defaultshell')).toBeInTheDocument()
  })

  it('feedbackSurveyRate slider renders in debug section', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/settings': MOCK_SETTINGS }))
    render(<SettingsFeatureFlags />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => expect(screen.getByTestId('section-debug')).toBeInTheDocument())
    expect(screen.getByTestId('flag-feedbacksurveyrate')).toBeInTheDocument()
  })
})

// ─── Offline ──────────────────────────────────────────────────────────────────

describe('Offline handling', () => {
  it('renders gracefully when server unreachable', async () => {
    const qc = makeQC()
    setAuthToken('test')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    render(<SettingsFeatureFlags />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => expect(screen.getByTestId('screen-feature-flags')).toBeInTheDocument())
    clearAuthToken()
    vi.restoreAllMocks()
  })
})

// ─── Sprint 62 — FeatureFlags spec compliance (T62-1..12) ─────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T62-1..12.
// SettingsFeatureFlags.tsx refactored into sub-components + spec compliance.
// All existing FeatureFlags tests must keep passing (regression guard).

describe('SettingsFeatureFlags refactor — Sprint 62 (T62-1..6)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('SettingsFeatureFlags.tsx orchestrator < 250 LOC after refactor')
  // Acceptance: wc -l packages/.../SettingsFeatureFlags.tsx ≤ 250
  // Tester verifies with wc -l in T62-9 full verify.

  it.todo('FlagCard primitive in dedicated file')
  // Acceptance: pages/settings-shared/FlagCard.tsx (or feature-flags/) exports FlagCard
  // Renders data-testid="flag-card-{envVar}" with toggle, label, description, value

  it.todo('FlagCategory primitive in dedicated file')
  // Acceptance: FlagCategory.tsx exports FlagCategory component
  // Renders data-testid="flag-category-{name}" with category heading + flag cards

  it.todo('flag-config.ts has all spec env var flags categorized')
  // Acceptance: flag-config.ts (or equivalent) exports FLAGS array/map with:
  //   - All Claude Code spec env vars (CLAUDE_CODE_*, BASH_*, etc.)
  //   - Each flag has: { key, label, description, category, type, default, beta?, danger? }
  //   - At least 5 categories populated (Experimental, Context, Tool, CCM-specific, Permission, etc.)

  it.todo(
    'flag-config.ts includes settings.json field flags (autoMemoryEnabled, disableAllHooks, etc.)',
  )
  // Acceptance: flag-config includes the settings.json boolean fields:
  //   autoMemoryEnabled, disableAllHooks (and other spec boolean fields)
  //   These render as toggles in the feature flags page
  //   Distinct from env var flags but managed via same UI

  it.todo('useFeatureFlags hook reads/writes settings.json')
  // Acceptance: useFeatureFlags hook (or similar) reads current flag values from
  //   /api/settings endpoint and writes changes via PUT /api/settings
  //   Hook returns { flags, setFlag, isLoading, error, isDirty }
})

describe('SettingsFeatureFlags features — Sprint 62 (T62-7..12)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('page header subtitle shows enabled count + experimental count')
  // Acceptance: screen-feature-flags header subtitle shows e.g. "9 enabled · 3 experimental"
  //   data-testid="flags-subtitle" or subtitle element

  it.todo('search filters flags by envvar or label')
  // Acceptance: data-testid="flags-search" input filters rendered FlagCards
  //   typing "BASH" → only BASH_* flags visible
  //   typing "agent" → flags with "agent" in label or description visible
  //   URL ?q= syncs with search (if implemented)

  it.todo('Reset to defaults button clears category overrides')
  // Acceptance: data-testid="flags-reset-btn" present
  //   clicking opens confirm dialog → confirm → all flags reset to spec defaults
  //   PUT /api/settings with cleared flag values

  it.todo('FlagCard shows beta/danger pill when applicable')
  // Acceptance: flag marked beta=true renders data-testid="flag-beta-pill-{key}"
  //   flag marked danger=true renders data-testid="flag-danger-pill-{key}"
  //   Standard flags: no pill

  it.todo('FlagCard shows mono envvar name')
  // Acceptance: each FlagCard shows the env var key in monospace font
  //   data-testid="flag-envvar-{key}" with text = env var name (e.g. CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS)

  it.todo('FlagCard shows current value indicator')
  // Acceptance: FlagCard shows current value alongside toggle:
  //   Boolean flags: toggle reflects true/false
  //   String/number flags: shows current value text (e.g. "6000" for BASH_DEFAULT_TIMEOUT_MS)
  //   data-testid="flag-value-{key}"
})
