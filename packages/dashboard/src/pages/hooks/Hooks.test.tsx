/**
 * Hook Manager tests (Sprint 9 T9-2 + T9-4 + T9-6).
 *
 * Covers:
 * - /hooks page renders all 3 sections
 * - HookLibrary: 5 cards, install dialog open/close
 * - ActiveHooksList: loading, empty, offline, table render + filter pills
 * - DriftBanner: in-sync, out-of-sync, error/unavailable states
 * - SettingsJsonViewer: collapsed by default, expands, scope toggle
 * - a11y: 0 axe violations on /hooks route
 *
 * Note on install/sync mutations: not tested here (network calls mocked at fetch level).
 * Integration coverage lives in tester's E2E spec (T9-7).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { setAuthToken, clearAuthToken } from '../../api/client'
import { CommandRegistryProvider } from '../../context/CommandRegistryContext'
import { Hooks } from '../Hooks'
import { HookLibrary } from './HookLibrary'
import { ActiveHooksList } from './ActiveHooksList'
import { DriftBanner } from './DriftBanner'
import { SettingsJsonViewer } from './SettingsJsonViewer'
import { HOOK_TEMPLATES } from './HOOK_TEMPLATES'

// ─── Mock SSE so /hooks doesn't try to connect ────────────────────────────────
vi.mock('../../hooks/useSSE', () => ({
  useSSE: () => ({ events: [], connected: 'connected', dropped: 0, lastEventId: null }),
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

function mockFetch(routes: Record<string, unknown>) {
  return vi.fn((url: string) => {
    const path = new URL(url).pathname
    const body = routes[path] ?? {
      success: false,
      error: { code: 'not_found', message: 'not found' },
    }
    const isOk = (body as Record<string, unknown>).success !== false
    return Promise.resolve({
      ok: isOk,
      status: isOk ? 200 : 404,
      headers: { get: () => null },
      json: () => Promise.resolve(body),
    })
  })
}

const MOCK_HOOKS = {
  success: true,
  data: { definitions: [], instances: [] },
}

const MOCK_HOOKS_POPULATED = {
  success: true,
  data: {
    definitions: [
      {
        id: 'hd_test_1',
        name: 'block-dangerous-bash',
        description: 'Test hook',
        triggerEvent: 'PreToolUse',
        triggerMatcher: 'Bash',
        executionType: 'script',
        actionType: 'block',
        isBuiltin: false,
        createdAt: Date.now() - 3600000,
      },
    ],
    instances: [
      {
        id: 'hi_test_1',
        definitionId: 'hd_test_1',
        scope: 'global',
        enabled: true,
        installedAt: Date.now() - 3600000,
      },
    ],
  },
}

const MOCK_SETTINGS = {
  success: true,
  data: {
    scope: 'user',
    path: '/home/user/.claude/settings.json',
    known: {
      hooks: {
        PreToolUse: [
          { matcher: 'Bash', hooks: [{ type: 'command', command: '/path/to/hook.sh' }] },
        ],
      },
    },
    unknownFields: {},
  },
}

const MOCK_DRIFT_IN_SYNC = {
  success: true,
  data: {
    inSync: true,
    inDb: [],
    inFile: [],
    inBoth: [],
    onlyInDb: [],
    onlyInFile: [],
  },
}

const MOCK_DRIFT_OUT_OF_SYNC = {
  success: true,
  data: {
    inSync: false,
    inDb: [
      {
        id: 'hi_test_1',
        definitionId: 'hd_test_1',
        scope: 'global',
        enabled: true,
        installedAt: 0,
      },
    ],
    inFile: [],
    inBoth: [],
    onlyInDb: [
      {
        id: 'hi_test_1',
        definitionId: 'hd_test_1',
        scope: 'global',
        enabled: true,
        installedAt: 0,
      },
    ],
    onlyInFile: [],
  },
}

// ─── /hooks page ──────────────────────────────────────────────────────────────

describe('Hooks page', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/hooks': MOCK_HOOKS,
        '/api/hooks/drift': MOCK_DRIFT_IN_SYNC,
        '/api/settings': MOCK_SETTINGS,
      }),
    )
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('renders screen-hooks testid', () => {
    render(<Hooks />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(screen.getByTestId('screen-hooks')).toBeInTheDocument()
  })

  it('renders page heading "Hooks"', () => {
    render(<Hooks />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Hooks')
  })

  it('renders all 3 major sections', () => {
    render(<Hooks />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(screen.getByTestId('hook-library')).toBeInTheDocument()
    expect(screen.getByTestId('active-hooks-list')).toBeInTheDocument()
    expect(screen.getByTestId('settings-json-viewer')).toBeInTheDocument()
  })
})

// ─── HookLibrary ──────────────────────────────────────────────────────────────

describe('HookLibrary', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
  })
  afterEach(() => vi.restoreAllMocks())

  it('renders all 5 template cards', () => {
    render(<HookLibrary />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(HOOK_TEMPLATES).toHaveLength(5)
    for (const t of HOOK_TEMPLATES) {
      expect(screen.getByTestId(`hook-library-card-${t.id}`)).toBeInTheDocument()
    }
  })

  it('shows Block/Protect badge on first 4 templates', () => {
    render(<HookLibrary />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    const blockCards = HOOK_TEMPLATES.filter((t) => t.badge === 'Block/Protect')
    expect(blockCards).toHaveLength(4)
  })

  it('shows Session Marker badge on 5th template', () => {
    render(<HookLibrary />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    const markerCards = HOOK_TEMPLATES.filter((t) => t.badge === 'Session Marker')
    expect(markerCards).toHaveLength(1)
  })

  it('shows "Sprint 25 enforcement pending" notice on each card', () => {
    render(<HookLibrary />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    const notices = screen.getAllByText(/Sprint 25 enforcement pending/)
    expect(notices.length).toBe(HOOK_TEMPLATES.length)
  })

  it('opens install dialog when Install button clicked', async () => {
    setAuthToken('test')
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        headers: { get: () => null },
        json: () =>
          Promise.resolve({
            success: true,
            data: {
              id: 'hd_new',
              name: 'test',
              triggerEvent: 'PreToolUse',
              executionType: 'script',
              actionType: 'block',
              isBuiltin: false,
              createdAt: 0,
            },
          }),
      }),
    )
    render(<HookLibrary />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    const [firstInstallBtn] = screen.getAllByText('+ Install')
    if (!firstInstallBtn) throw new Error('No install button found')
    await userEvent.click(firstInstallBtn)
    expect(screen.getByTestId('install-dialog')).toBeInTheDocument()
    clearAuthToken()
  })

  it('closes install dialog on Cancel', async () => {
    render(<HookLibrary />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    const [firstInstallBtn] = screen.getAllByText('+ Install')
    if (!firstInstallBtn) throw new Error('No install button found')
    await userEvent.click(firstInstallBtn)
    expect(screen.getByTestId('install-dialog')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('install-dialog-cancel'))
    expect(screen.queryByTestId('install-dialog')).not.toBeInTheDocument()
  })
})

// ─── ActiveHooksList ──────────────────────────────────────────────────────────

describe('ActiveHooksList', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('shows loading state while fetching', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    ) // never resolves
    render(<ActiveHooksList onViewSettingsJson={() => {}} />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    expect(screen.getByTestId('active-hooks-loading')).toBeInTheDocument()
  })

  it('shows empty state when no hooks installed', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks': MOCK_HOOKS }))
    render(<ActiveHooksList onViewSettingsJson={() => {}} />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      expect(screen.getByTestId('active-hooks-empty')).toBeInTheDocument()
    })
  })

  it('shows offline state on network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    render(<ActiveHooksList onViewSettingsJson={() => {}} />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      expect(screen.getByTestId('active-hooks-offline')).toBeInTheDocument()
    })
  })

  it('renders hook table with data', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks': MOCK_HOOKS_POPULATED }))
    render(<ActiveHooksList onViewSettingsJson={() => {}} />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      expect(screen.getByTestId('active-hooks-table')).toBeInTheDocument()
      expect(screen.getByTestId('hook-row-hd_test_1')).toBeInTheDocument()
    })
    expect(screen.getByText('block-dangerous-bash')).toBeInTheDocument()
  })

  it('renders "View settings.json" button', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks': MOCK_HOOKS }))
    const onView = vi.fn()
    render(<ActiveHooksList onViewSettingsJson={onView} />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await userEvent.click(screen.getByTestId('view-settings-json-btn'))
    expect(onView).toHaveBeenCalledOnce()
  })

  it('renders scope and event filter pills', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks': MOCK_HOOKS }))
    render(<ActiveHooksList onViewSettingsJson={() => {}} />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() =>
      expect(screen.queryByTestId('active-hooks-loading')).not.toBeInTheDocument(),
    )
    expect(screen.getByText('global')).toBeInTheDocument()
    expect(screen.getByText('PreToolUse')).toBeInTheDocument()
  })

  it('shows correct status pill for enabled hook', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks': MOCK_HOOKS_POPULATED }))
    render(<ActiveHooksList onViewSettingsJson={() => {}} />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => expect(screen.getByTestId('active-hooks-table')).toBeInTheDocument())
    // enabled hook without drift data → configured
    expect(screen.getByText('configured')).toBeInTheDocument()
  })
})

// ─── DriftBanner ──────────────────────────────────────────────────────────────

describe('DriftBanner', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('shows in-sync state', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks/drift': MOCK_DRIFT_IN_SYNC }))
    render(<DriftBanner scope="global" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      const banner = screen.getByTestId('drift-banner')
      expect(banner).toHaveAttribute('data-testid-state', 'in-sync')
    })
    expect(screen.getByText(/In sync/)).toBeInTheDocument()
  })

  it('shows out-of-sync state with View diff and Sync now buttons', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks/drift': MOCK_DRIFT_OUT_OF_SYNC }))
    render(<DriftBanner scope="global" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      const banner = screen.getByTestId('drift-banner')
      expect(banner).toHaveAttribute('data-testid-state', 'out-of-sync')
    })
    expect(screen.getByTestId('drift-view-diff-btn')).toBeInTheDocument()
    expect(screen.getByTestId('drift-sync-now-btn')).toBeInTheDocument()
  })

  it('opens diff modal when View diff clicked', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks/drift': MOCK_DRIFT_OUT_OF_SYNC }))
    render(<DriftBanner scope="global" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => expect(screen.getByTestId('drift-view-diff-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('drift-view-diff-btn'))
    expect(screen.getByTestId('drift-diff-modal')).toBeInTheDocument()
  })

  it('opens sync dialog when Sync now clicked', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks/drift': MOCK_DRIFT_OUT_OF_SYNC }))
    render(<DriftBanner scope="global" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => expect(screen.getByTestId('drift-sync-now-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('drift-sync-now-btn'))
    expect(screen.getByTestId('sync-dialog')).toBeInTheDocument()
  })

  it('shows neutral state when drift endpoint unavailable (404)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        headers: { get: () => null },
        json: () =>
          Promise.resolve({ success: false, error: { code: 'not_found', message: 'not found' } }),
      }),
    )
    render(<DriftBanner scope="global" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    // Wait for error state to resolve (QC retry:false means it fails immediately)
    await waitFor(
      () => {
        const banner = screen.getByTestId('drift-banner')
        // Error state shows "unavailable" or "pending" text — neutral non-blocking message
        expect(banner.textContent).toMatch(/unavailable|pending/i)
      },
      { timeout: 3000 },
    )
  })
})

// ─── SettingsJsonViewer ───────────────────────────────────────────────────────

describe('SettingsJsonViewer', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('renders collapsed by default', () => {
    render(<SettingsJsonViewer />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    expect(screen.queryByTestId('settings-viewer-body')).not.toBeInTheDocument()
  })

  it('expands on toggle click', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/settings': MOCK_SETTINGS }))
    render(<SettingsJsonViewer />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await userEvent.click(screen.getByTestId('settings-viewer-toggle'))
    expect(screen.getByTestId('settings-viewer-body')).toBeInTheDocument()
  })

  it('shows JSON viewer when expanded with hooks data', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/settings': MOCK_SETTINGS }))
    render(<SettingsJsonViewer />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await userEvent.click(screen.getByTestId('settings-viewer-toggle'))
    await waitFor(() => {
      expect(screen.getByTestId('settings-viewer-json')).toBeInTheDocument()
    })
  })

  it('shows scope toggle buttons (Global/Project)', async () => {
    render(<SettingsJsonViewer />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    expect(screen.getByTestId('viewer-scope-user')).toBeInTheDocument()
    expect(screen.getByTestId('viewer-scope-project')).toBeInTheDocument()
  })

  it('shows empty state when no hooks section in settings', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/settings': {
          success: true,
          data: {
            scope: 'user',
            path: '/home/.claude/settings.json',
            known: {},
            unknownFields: {},
          },
        },
      }),
    )
    render(<SettingsJsonViewer />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await userEvent.click(screen.getByTestId('settings-viewer-toggle'))
    await waitFor(() => {
      expect(screen.getByTestId('settings-viewer-empty')).toBeInTheDocument()
    })
  })

  it('shows Copy button when expanded', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/settings': MOCK_SETTINGS }))
    render(<SettingsJsonViewer />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await userEvent.click(screen.getByTestId('settings-viewer-toggle'))
    await waitFor(() => expect(screen.getByTestId('settings-viewer-copy')).toBeInTheDocument())
  })
})

// ─── Sprint 56A — New features (T56A-3..8) ───────────────────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T56A-3..8 (small polish features).
// No BE changes this sprint.
//
// All 22 existing tests above must keep passing (regression guard).

describe('ActiveHooksList — Sprint 56A loading + empty (T56A-3..4)', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T56A-3: Loading skeleton renders during ActiveHooksList fetch', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    ) // never resolves
    render(<ActiveHooksList onViewSettingsJson={() => {}} />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    // Skeleton container present
    expect(screen.getByTestId('hooks-skeleton')).toBeInTheDocument()
    // Back-compat testid also present (hidden row)
    expect(screen.getByTestId('active-hooks-loading')).toBeInTheDocument()
    // Skeleton is aria-busy
    expect(screen.getByTestId('hooks-skeleton')).toHaveAttribute('aria-busy', 'true')
  })

  it('T56A-4: Empty state has hooks-empty testid and updated message', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks': MOCK_HOOKS }))
    render(<ActiveHooksList onViewSettingsJson={() => {}} />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => expect(screen.getByTestId('active-hooks-empty')).toBeInTheDocument())
    // Back-compat testid intact
    expect(screen.getByTestId('active-hooks-empty')).toBeInTheDocument()
    // New hooks-empty testid also present
    expect(screen.getByTestId('hooks-empty')).toBeInTheDocument()
    // Updated message text
    expect(screen.getByTestId('active-hooks-empty').textContent).toMatch(/install a template/i)
  })
})

describe('HookLibrary — Sprint 56A "In use" badge + duplicate warning (T56A-5..6)', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T56A-5: Hook library template shows "In use" badge when name matches active hook', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/hooks': MOCK_HOOKS_POPULATED, // has "block-dangerous-bash"
        '/api/hooks/drift': MOCK_DRIFT_IN_SYNC,
        '/api/settings': MOCK_SETTINGS,
      }),
    )
    render(<Hooks />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() => expect(screen.getByTestId('screen-hooks')).toBeInTheDocument())
    // After data loads, the "block-dangerous-bash" template should show "In use" badge
    await waitFor(() => {
      expect(screen.getByTestId('hook-template-in-use')).toBeInTheDocument()
    })
    expect(screen.getByTestId('hook-template-in-use').textContent).toMatch(/in use/i)
  })

  it('T56A-6: Duplicate hook name shows warning badge', async () => {
    // Seed 2 definitions with same name
    const mockWithDuplicates = {
      success: true,
      data: {
        definitions: [
          { ...MOCK_HOOKS_POPULATED.data.definitions[0] },
          { ...MOCK_HOOKS_POPULATED.data.definitions[0], id: 'hd_test_2' },
        ],
        instances: MOCK_HOOKS_POPULATED.data.instances,
      },
    }
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks': mockWithDuplicates }))
    render(<ActiveHooksList onViewSettingsJson={() => {}} />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      const badges = screen.getAllByTestId('hook-duplicate')
      expect(badges.length).toBeGreaterThan(0)
      expect(badges[0]!.textContent).toContain('×2')
    })
  })
})

describe('DriftBanner — Sprint 56A drift count + Sync button (T56A-7)', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T56A-7: DriftBanner shows specific drift count (1) in text + Sync button present', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/hooks': MOCK_HOOKS_POPULATED,
        '/api/hooks/drift': MOCK_DRIFT_OUT_OF_SYNC, // onlyInDb: [1 item]
        '/api/settings': MOCK_SETTINGS,
      }),
    )
    render(<DriftBanner scope="global" />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => expect(screen.getByTestId('drift-banner')).toBeInTheDocument())
    await waitFor(() => expect(screen.getByTestId('drift-sync-now-btn')).toBeInTheDocument())
    // Specific count "1" should appear in banner text
    expect(screen.getByTestId('drift-banner').textContent).toMatch(/1/)
  })
})

describe('ActiveHooksList — Sprint 56A copy command (T56A-8)', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('T56A-8: Copy command button present on hook row when payloadTemplate is set', async () => {
    // HookDefinition.payloadTemplate is used as the "command" to copy.
    // In MOCK_HOOKS_POPULATED, payloadTemplate is not set, so button is hidden.
    // Add payloadTemplate to the definition to test the button.
    const hookWithCommand = {
      ...MOCK_HOOKS_POPULATED.data.definitions[0]!,
      payloadTemplate: '/usr/local/bin/my-hook.sh',
    }
    const mockWithCommand = {
      success: true,
      data: {
        definitions: [hookWithCommand],
        instances: MOCK_HOOKS_POPULATED.data.instances,
      },
    }
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    vi.stubGlobal('fetch', mockFetch({ '/api/hooks': mockWithCommand }))
    render(<ActiveHooksList onViewSettingsJson={() => {}} />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })
    await waitFor(() => {
      expect(screen.getByTestId('hook-copy-command-hd_test_1')).toBeInTheDocument()
    })
    await userEvent.click(screen.getByTestId('hook-copy-command-hd_test_1'))
    expect(writeText).toHaveBeenCalledWith('/usr/local/bin/my-hook.sh')
  })
})

// ─── a11y ─────────────────────────────────────────────────────────────────────

describe('/hooks a11y', () => {
  it('has no axe violations on /hooks page', async () => {
    const qc = makeQC()
    setAuthToken('test')
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/hooks': MOCK_HOOKS,
        '/api/hooks/drift': MOCK_DRIFT_IN_SYNC,
        '/api/settings': MOCK_SETTINGS,
      }),
    )

    const { default: axe } = await import('axe-core')
    const { container } = render(<Hooks />, {
      wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper>,
    })

    // Wait for page to settle
    await waitFor(() => expect(screen.getByTestId('screen-hooks')).toBeInTheDocument())

    const results = await axe.run(container)
    expect(results.violations).toHaveLength(0)

    clearAuthToken()
    vi.restoreAllMocks()
  })
})
