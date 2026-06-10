/**
 * Sprint 62 tests — Feature Flags refactor + spec compliance.
 * T62-1: SECTIONS imported from flag-config.ts
 * T62-3: FlagCategory shows "X of Y on"
 * T62-4: FlagCard renders label, mono key, description, value, beta/danger pills
 * T62-5: Reset to defaults button
 * T62-6: Header subtitle shows "N enabled · M experimental"
 * T62-7: Search filters flags by name or env var
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { CommandRegistryProvider } from '../context/CommandRegistryContext'
import { setAuthToken, clearAuthToken } from '../api/client'
import { SettingsFeatureFlags } from './SettingsFeatureFlags'
import { SECTIONS, ALL_FLAGS, EXPERIMENTAL_FLAGS } from './feature-flags/flag-config'
import { FlagCard } from './feature-flags/FlagCard'
import { FlagCategory } from './feature-flags/FlagCategory'

// ─── Helpers ──────────────────────────────────────────────────────────────────

vi.mock('../hooks/useSettingsChanged', () => ({
  useSettingsChanged: () => ({ lastChange: null, refetch: vi.fn(), changeCount: 0 }),
}))

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
}

function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={makeQC()}>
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
      env: { CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: '1' },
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
    unknownFields: {},
  },
}

function mockSettingsFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const path = new URL(url).pathname
      const body = path.includes('/api/settings') ? MOCK_SETTINGS : { success: true, data: null }
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: () => Promise.resolve(body),
      })
    }),
  )
}

// ─── T62-1: flag-config.ts structure ─────────────────────────────────────────

describe('flag-config.ts — T62-1', () => {
  it('SECTIONS has 9 sections (back-compat)', () => {
    expect(SECTIONS).toHaveLength(9)
  })

  it('ALL_FLAGS contains all flags across sections', () => {
    const allFromSections = SECTIONS.flatMap((s) => s.fields)
    expect(ALL_FLAGS.length).toBe(allFromSections.length)
  })

  it('EXPERIMENTAL_FLAGS contains only beta-flagged fields', () => {
    for (const f of EXPERIMENTAL_FLAGS) {
      expect(f.beta).toBe(true)
    }
  })

  it('all sections have required id, title, fields', () => {
    for (const s of SECTIONS) {
      expect(s.id).toBeTruthy()
      expect(s.title).toBeTruthy()
      expect(Array.isArray(s.fields)).toBe(true)
    }
  })

  it('contains spec flags from Sprint 62', () => {
    const keys = ALL_FLAGS.map((f) => f.key)
    expect(keys).toContain('CLAUDE_CODE_USE_POWERSHELL_TOOL')
    expect(keys).toContain('CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS')
    expect(keys).toContain('CLAUDE_CODE_IDE_SKIP_AUTO_INSTALL')
    expect(keys).toContain('CLAUDE_CODE_SKIP_PROMPT_HISTORY')
    expect(keys).toContain('autoMemoryEnabled')
    expect(keys).toContain('disableSkillShellExecution')
  })
})

// ─── T62-4: FlagCard ──────────────────────────────────────────────────────────

describe('FlagCard — T62-4', () => {
  const betaField = {
    key: 'CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS',
    label: 'Agent Teams mode',
    desc: 'Run multiple agents',
    type: 'toggle' as const,
    bucket: 'env' as const,
    beta: true,
  }

  it('renders label and mono key', () => {
    render(<FlagCard field={betaField} value={false} onChange={() => {}} />, { wrapper: Wrapper })
    expect(screen.getByText('Agent Teams mode')).toBeInTheDocument()
    expect(screen.getByTestId(`flag-key-${betaField.key}`)).toBeInTheDocument()
  })

  it('renders beta pill for beta flags', () => {
    render(<FlagCard field={betaField} value={false} onChange={() => {}} />, { wrapper: Wrapper })
    expect(screen.getByTestId(`flag-beta-pill-${betaField.key}`)).toBeInTheDocument()
  })

  it('renders danger pill for dangerous flags', () => {
    const dangerField = { ...betaField, key: 'DANGER_FLAG', beta: false, dangerous: true }
    render(<FlagCard field={dangerField} value={false} onChange={() => {}} />, { wrapper: Wrapper })
    expect(screen.getByTestId(`flag-danger-pill-${dangerField.key}`)).toBeInTheDocument()
  })

  it('shows ="1" for enabled env toggle', () => {
    render(<FlagCard field={betaField} value={'1'} onChange={() => {}} />, { wrapper: Wrapper })
    expect(screen.getByTestId(`flag-value-${betaField.key}`).textContent).toContain('"1"')
  })

  it('shows ="0" for disabled env toggle', () => {
    render(<FlagCard field={betaField} value={'0'} onChange={() => {}} />, { wrapper: Wrapper })
    expect(screen.getByTestId(`flag-value-${betaField.key}`).textContent).toContain('"0"')
  })

  it('calls onChange when toggle clicked', async () => {
    const onChange = vi.fn()
    render(<FlagCard field={betaField} value={false} onChange={onChange} />, { wrapper: Wrapper })
    await userEvent.click(screen.getByTestId(`flag-toggle-${betaField.key}`))
    expect(onChange).toHaveBeenCalled()
  })
})

// ─── T62-3: FlagCategory ─────────────────────────────────────────────────────

describe('FlagCategory — T62-3', () => {
  const section = SECTIONS.find((s) => s.id === 'experimental')!

  it('renders section testid', () => {
    render(<FlagCategory section={section} values={{}} onChange={() => {}} />, { wrapper: Wrapper })
    expect(screen.getByTestId('section-experimental')).toBeInTheDocument()
  })

  it('shows "X of Y on" count badge', () => {
    render(<FlagCategory section={section} values={{}} onChange={() => {}} />, { wrapper: Wrapper })
    expect(screen.getByTestId('section-count-experimental')).toBeInTheDocument()
    expect(screen.getByTestId('section-count-experimental').textContent).toMatch(/of.*on/)
  })

  it('updates count when flags enabled', () => {
    const values = { CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: '1' }
    render(<FlagCategory section={section} values={values} onChange={() => {}} />, {
      wrapper: Wrapper,
    })
    expect(screen.getByTestId('section-count-experimental').textContent).toContain('1 of')
  })

  it('filters by search query', () => {
    render(<FlagCategory section={section} values={{}} onChange={() => {}} searchQ="FORK" />, {
      wrapper: Wrapper,
    })
    // Only CLAUDE_CODE_FORK_SUBAGENT matches "FORK"
    expect(
      screen.queryByTestId('flag-card-CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS'),
    ).not.toBeInTheDocument()
    expect(screen.getByTestId('flag-card-CLAUDE_CODE_FORK_SUBAGENT')).toBeInTheDocument()
  })

  it('shows reset button when onResetCategory provided', () => {
    render(
      <FlagCategory section={section} values={{}} onChange={() => {}} onResetCategory={() => {}} />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('reset-category-experimental')).toBeInTheDocument()
  })
})

// ─── T62-6: Header subtitle ───────────────────────────────────────────────────

describe('SettingsFeatureFlags — T62-6: header subtitle', () => {
  beforeEach(() => {
    setAuthToken('test')
    mockSettingsFetch()
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('shows "enabled" count in subtitle', async () => {
    render(<SettingsFeatureFlags />, { wrapper: Wrapper })
    await waitFor(() => expect(screen.getByTestId('feature-flags-subtitle')).toBeInTheDocument())
    expect(screen.getByTestId('feature-flags-subtitle').textContent).toContain('enabled')
  })
})

// ─── T62-5: Reset to defaults ────────────────────────────────────────────────

describe('SettingsFeatureFlags — T62-5: reset to defaults', () => {
  beforeEach(() => {
    setAuthToken('test')
    mockSettingsFetch()
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('Reset to defaults button is present', () => {
    render(<SettingsFeatureFlags />, { wrapper: Wrapper })
    // Button is always rendered regardless of loading state
    expect(screen.getByTestId('reset-to-defaults-btn')).toBeInTheDocument()
  })
})

// ─── T62-7: Search ───────────────────────────────────────────────────────────

describe('SettingsFeatureFlags — T62-7: search', () => {
  beforeEach(() => {
    setAuthToken('test')
    mockSettingsFetch()
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('renders search input', () => {
    render(<SettingsFeatureFlags />, { wrapper: Wrapper })
    // Search is always rendered regardless of loading state
    expect(screen.getByTestId('feature-flags-search')).toBeInTheDocument()
  })
})
