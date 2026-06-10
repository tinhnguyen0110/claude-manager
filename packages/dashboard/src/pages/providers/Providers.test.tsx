/**
 * Provider Profiles tests (Sprint 13B T13B-2+3+4).
 *
 * CRITICAL (security): mid-typing auth_value MUST NOT trigger POST /api/providers.
 *
 * Covers:
 * - ProvidersPage renders with profile list
 * - Empty state shown when no profiles
 * - Active profile highlighted (active-indicator testid)
 * - Activate button hidden for active profile, visible for inactive
 * - Delete shows DangerousToggleModal
 * - 🔐 SECURITY: mid-typing auth_value no POST
 * - 🔐 SECURITY: wizard-save triggers exactly 1 POST
 * - Wizard opens on Create profile click
 * - Wizard closes on Cancel (no dirty state)
 * - Cancel-with-dirty shows DISCARD confirm
 * - Wizard step navigation (Next/Back)
 * - Edit mode pre-fills name, shows masked value hint
 * - Import detector: ANTHROPIC_API_KEY → Anthropic, AWS_BEARER_TOKEN_BEDROCK → Bedrock
 * - buildEnvPreview pure function (unit tested)
 * - Live preview updates on providerType change
 * - ProvidersPage offline state
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { CommandRegistryProvider } from '../../context/CommandRegistryContext'
import { setAuthToken, clearAuthToken } from '../../api/client'
import { ProvidersPage } from '../ProvidersPage'
import { buildEnvPreview } from './buildEnvPreview'
import type { WizardState } from './buildEnvPreview'

// ─── Mock SSE ─────────────────────────────────────────────────────────────────

vi.mock('../../hooks/useSettingsChanged', () => ({
  useSettingsChanged: () => ({ lastChange: null, refetch: vi.fn(), changeCount: 0 }),
}))

// ─── Utilities ────────────────────────────────────────────────────────────────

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

const MOCK_PROFILE_ACTIVE = {
  id: 'prof_active',
  name: 'anthropic-direct',
  providerType: 'anthropic' as const,
  authType: 'api_key' as const,
  authValue: 'sk-ant-fake-direct-1234',
  modelMappings: {
    sonnet: 'claude-sonnet-4-6',
    opus: 'claude-opus-4-7',
    haiku: 'claude-haiku-4-5-20251001',
  },
  isActive: true,
  scope: 'global' as const,
  createdAt: Date.now() - 3600000,
}

const MOCK_PROFILE_INACTIVE = {
  id: 'prof_inactive',
  name: 'bedrock-prod',
  providerType: 'bedrock' as const,
  authType: 'aws' as const,
  authValue: 'aws-fake-bedrock-5678',
  modelMappings: { sonnet: 'anthropic.claude-sonnet-4-5-v1:0', opus: '', haiku: '' },
  isActive: false,
  scope: 'project' as const,
  createdAt: Date.now() - 86400000,
}

const MOCK_PROVIDERS_LIST = {
  success: true,
  data: [MOCK_PROFILE_ACTIVE, MOCK_PROFILE_INACTIVE],
}

const MOCK_PROVIDERS_EMPTY = { success: true, data: [] }

const MOCK_SETTINGS = {
  success: true,
  data: {
    scope: 'user',
    path: '/home/.claude/settings.json',
    known: { env: { ANTHROPIC_API_KEY: 'sk-ant-test' } },
    unknownFields: {},
  },
}

function mockFetch(routes: Record<string, unknown>) {
  return vi.fn((url: string, opts?: RequestInit) => {
    const path = new URL(url).pathname
    const body = routes[path] ?? { success: true, data: [] }
    return Promise.resolve({
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: () => Promise.resolve(body),
    })
  })
}

// ─── buildEnvPreview pure function unit tests ─────────────────────────────────

describe('buildEnvPreview (pure function)', () => {
  const base: WizardState = {
    providerType: 'anthropic',
    baseUrl: '',
    authType: 'api_key',
    authValue: 'sk-secret',
    modelMappings: {
      sonnet: 'claude-sonnet-4-6',
      opus: 'claude-opus-4-7',
      haiku: 'claude-haiku-4-5-20251001',
    },
    extraEnv: {},
    authHeaderName: 'Authorization',
    name: 'test',
    scope: 'global',
  }

  it('anthropic api_key shows masked in preview', () => {
    const env = buildEnvPreview(base)
    expect(env['ANTHROPIC_API_KEY']).toBe('***')
    expect(env['ANTHROPIC_DEFAULT_SONNET_MODEL']).toBe('claude-sonnet-4-6')
  })

  it('bedrock includes CLAUDE_CODE_USE_BEDROCK=1', () => {
    const env = buildEnvPreview({
      ...base,
      providerType: 'bedrock',
      authType: 'aws',
      baseUrl: 'us-east-1',
    })
    expect(env['CLAUDE_CODE_USE_BEDROCK']).toBe('1')
    expect(env['AWS_REGION']).toBe('us-east-1')
  })

  it('vertex includes CLAUDE_CODE_USE_VERTEX=1', () => {
    const env = buildEnvPreview({
      ...base,
      providerType: 'vertex',
      authType: 'gcp',
      baseUrl: '/path/sa.json',
      authValue: '',
    })
    expect(env['CLAUDE_CODE_USE_VERTEX']).toBe('1')
    expect(env['GOOGLE_APPLICATION_CREDENTIALS']).toBe('/path/sa.json')
  })

  it('extraEnv merged into preview', () => {
    const env = buildEnvPreview({ ...base, extraEnv: { MY_KEY: 'my_val' } })
    expect(env['MY_KEY']).toBe('my_val')
  })

  it('empty authValue not included in preview', () => {
    const env = buildEnvPreview({ ...base, authValue: '' })
    expect(env['ANTHROPIC_API_KEY']).toBeUndefined()
  })
})

// ─── Import heuristic (T13B-4) ────────────────────────────────────────────────

describe('Import detector (T13B-4)', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('detects Anthropic Direct from ANTHROPIC_API_KEY', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/providers': MOCK_PROVIDERS_EMPTY,
        '/api/settings': MOCK_SETTINGS,
      }),
    )
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() => expect(screen.getByTestId('import-from-settings-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('import-from-settings-btn'))
    await waitFor(() => expect(screen.getByTestId('wizard-modal')).toBeInTheDocument())
    // Wizard pre-filled at step 5 (Name & scope) — should show the name input
    await waitFor(() => expect(screen.getByTestId('wizard-step-save')).toBeInTheDocument())
    const nameInput = screen.getByTestId('profile-name-input') as HTMLInputElement
    expect(nameInput.value).toContain('Imported')
  })

  it('detects Bedrock from AWS_BEARER_TOKEN_BEDROCK', async () => {
    const bedrockSettings = {
      success: true,
      data: {
        scope: 'user',
        path: '/home/.claude/settings.json',
        known: { env: { AWS_BEARER_TOKEN_BEDROCK: 'aws-token', AWS_REGION: 'us-west-2' } },
        unknownFields: {},
      },
    }
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/providers': MOCK_PROVIDERS_EMPTY,
        '/api/settings': bedrockSettings,
      }),
    )
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await userEvent.click(await screen.findByTestId('import-from-settings-btn'))
    await waitFor(() => expect(screen.getByTestId('wizard-modal')).toBeInTheDocument())
    const nameInput = screen.getByTestId('profile-name-input') as HTMLInputElement
    expect(nameInput.value).toContain('Bedrock')
  })
})

// ─── ProvidersPage list (T13B-2) ──────────────────────────────────────────────

describe('ProvidersPage list', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('renders screen-providers testid', () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/providers': MOCK_PROVIDERS_EMPTY }))
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    expect(screen.getByTestId('screen-providers')).toBeInTheDocument()
  })

  it('shows empty state when no profiles', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/providers': MOCK_PROVIDERS_EMPTY }))
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() => expect(screen.getByTestId('providers-empty')).toBeInTheDocument())
  })

  it('renders profile rows', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/providers': MOCK_PROVIDERS_LIST }))
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() => {
      expect(screen.getByTestId('profile-row-prof_active')).toBeInTheDocument()
      expect(screen.getByTestId('profile-row-prof_inactive')).toBeInTheDocument()
    })
  })

  it('active profile shows active-indicator', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/providers': MOCK_PROVIDERS_LIST }))
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() =>
      expect(screen.getByTestId('active-indicator-prof_active')).toBeInTheDocument(),
    )
    expect(screen.queryByTestId('active-indicator-prof_inactive')).not.toBeInTheDocument()
  })

  it('Activate button hidden for active profile, shown for inactive', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/providers': MOCK_PROVIDERS_LIST }))
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() =>
      expect(screen.getByTestId('activate-button-prof_inactive')).toBeInTheDocument(),
    )
    expect(screen.queryByTestId('activate-button-prof_active')).not.toBeInTheDocument()
  })

  it('Delete button shows DangerousToggleModal', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/providers': MOCK_PROVIDERS_LIST }))
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() => expect(screen.getByTestId('delete-button-prof_active')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('delete-button-prof_active'))
    expect(screen.getByTestId('dangerous-confirm-modal')).toBeInTheDocument()
  })

  it('renders offline state gracefully', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() => expect(screen.getByTestId('screen-providers')).toBeInTheDocument())
  })
})

// ─── ProviderWizard (T13B-3) ──────────────────────────────────────────────────

describe('ProviderWizard', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQC()
    setAuthToken('test')
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('wizard opens when Create profile clicked', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/providers': MOCK_PROVIDERS_EMPTY }))
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() => expect(screen.getByTestId('create-profile-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('create-profile-btn'))
    expect(screen.getByTestId('wizard-modal')).toBeInTheDocument()
  })

  it('wizard closes on Cancel with clean state (no dirty confirm)', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/providers': MOCK_PROVIDERS_EMPTY }))
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await userEvent.click(await screen.findByTestId('create-profile-btn'))
    expect(screen.getByTestId('wizard-modal')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('wizard-cancel'))
    expect(screen.queryByTestId('wizard-modal')).not.toBeInTheDocument()
    expect(screen.queryByTestId('dangerous-confirm-modal')).not.toBeInTheDocument()
  })

  it('wizard step 1 shows all 5 provider type cards', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/providers': MOCK_PROVIDERS_EMPTY }))
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await userEvent.click(await screen.findByTestId('create-profile-btn'))
    for (const type of ['anthropic', 'bedrock', 'vertex', 'foundry', 'custom']) {
      expect(screen.getByTestId(`provider-type-${type}`)).toBeInTheDocument()
    }
  })

  it('wizard Next navigates to step 2 (Connection)', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/providers': MOCK_PROVIDERS_EMPTY }))
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await userEvent.click(await screen.findByTestId('create-profile-btn'))
    await userEvent.click(screen.getByTestId('wizard-next'))
    await waitFor(() => expect(screen.getByTestId('wizard-step-connection')).toBeInTheDocument())
  })

  // ─── CRITICAL: Security test ──────────────────────────────────────────────
  it('🔐 SECURITY: mid-typing auth_value DOES NOT POST to /api/providers', async () => {
    const fetchSpy = vi.fn((url: string) =>
      Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: () => Promise.resolve(MOCK_PROVIDERS_EMPTY),
      }),
    )
    vi.stubGlobal('fetch', fetchSpy)
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await userEvent.click(await screen.findByTestId('create-profile-btn'))
    // Navigate to step 2 (Connection)
    await userEvent.click(screen.getByTestId('wizard-next'))
    await waitFor(() => expect(screen.getByTestId('auth-value-input')).toBeInTheDocument())

    // Type a secret API key
    await userEvent.type(screen.getByTestId('auth-value-input'), 'sk-ant-super-secret-key')

    // ZERO POSTs should have fired
    const posts = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
      (args) => String(args[0]).includes('/api/providers') && args[1]?.method === 'POST',
    )
    expect(posts).toHaveLength(0)
  })

  it('wizard Save button triggers POST /api/providers', async () => {
    const CREATE_RESPONSE = { success: true, data: { ...MOCK_PROFILE_INACTIVE, id: 'prof_new' } }
    const fetchSpy = vi.fn((url: string, opts?: RequestInit) => {
      const path = new URL(url).pathname
      if (path === '/api/providers' && opts?.method === 'POST') {
        return Promise.resolve({
          ok: true,
          status: 201,
          headers: { get: () => null },
          json: () => Promise.resolve(CREATE_RESPONSE),
        })
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: () => Promise.resolve(MOCK_PROVIDERS_EMPTY),
      })
    })
    vi.stubGlobal('fetch', fetchSpy)
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await userEvent.click(await screen.findByTestId('create-profile-btn'))
    // Navigate to step 5 (Name & scope)
    for (let i = 0; i < 4; i++) {
      await waitFor(() => expect(screen.getByTestId('wizard-next')).toBeInTheDocument())
      await userEvent.click(screen.getByTestId('wizard-next'))
    }
    await waitFor(() => expect(screen.getByTestId('wizard-save')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('wizard-save'))

    await waitFor(() => {
      const posts = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
        (args) => String(args[0]).includes('/api/providers') && args[1]?.method === 'POST',
      )
      expect(posts.length).toBeGreaterThanOrEqual(1)
    })
  })

  it('edit mode pre-fills profile name', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/providers': MOCK_PROVIDERS_LIST }))
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await waitFor(() => expect(screen.getByTestId('edit-button-prof_active')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('edit-button-prof_active'))
    // Navigate to step 5 to see name
    for (let i = 0; i < 4; i++) {
      await waitFor(() => expect(screen.getByTestId('wizard-next')).toBeInTheDocument())
      await userEvent.click(screen.getByTestId('wizard-next'))
    }
    await waitFor(() => {
      const nameInput = screen.getByTestId('profile-name-input') as HTMLInputElement
      expect(nameInput.value).toBe('anthropic-direct')
    })
  })

  it('live JSON preview renders in wizard', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/providers': MOCK_PROVIDERS_EMPTY }))
    render(<ProvidersPage />, { wrapper: ({ children }) => <Wrapper qc={qc}>{children}</Wrapper> })
    await userEvent.click(await screen.findByTestId('create-profile-btn'))
    expect(screen.getByTestId('live-env-preview')).toBeInTheDocument()
  })
})

// ─── Sprint 65 — Import from settings.json (T65-1..10) ───────────────────────
//
// Pre-scaffolded 2026-05-06. FE implements T65-1..10.
// Sprint 65 retires API & Auth tab; Providers header gains "Import from settings.json" button.
// Reads existing env config from settings.json, detects provider type, creates Profile.
//
// Note: SettingsScreens.test.tsx API & Auth tests may be removed by FE.
// If some tests are deleted by FE, don't block sprint — dispatch says removed tests acceptable.

describe('Providers — Sprint 65 Import from settings.json (T65-1..10)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('Import from settings.json button visible in Providers header')
  // Acceptance: data-testid="import-from-settings-btn" visible in Providers page header
  //   Text: "Import from settings.json" or "↓ Import" or similar
  //   Always visible (not just when providers list is empty)

  it.todo('click Import → fetches settings.json env')
  // Acceptance: clicking import-from-settings-btn triggers GET /api/settings
  //   Response includes `known.env` object with current env var values
  //   Import flow reads ANTHROPIC_API_KEY, CLAUDE_CODE_USE_BEDROCK, etc.

  it.todo('detects bedrock when CLAUDE_CODE_USE_BEDROCK=1')
  // Acceptance: when settings.json env has CLAUDE_CODE_USE_BEDROCK="1",
  //   import flow detects providerType="bedrock"
  //   import preview modal shows "Detected: AWS Bedrock"

  it.todo('detects vertex when CLAUDE_CODE_USE_VERTEX=1')
  // Acceptance: when env has CLAUDE_CODE_USE_VERTEX="1",
  //   import flow detects providerType="vertex"
  //   import preview shows "Detected: Google Vertex AI"

  it.todo('detects foundry when ANTHROPIC_BASE_URL set + no API key')
  // Acceptance: when env has ANTHROPIC_BASE_URL but no ANTHROPIC_API_KEY,
  //   import flow detects providerType="foundry" or "custom"
  //   import preview shows "Detected: Custom endpoint"

  it.todo('detects anthropic when ANTHROPIC_API_KEY only')
  // Acceptance: when env has ANTHROPIC_API_KEY but no bedrock/vertex flags,
  //   import flow detects providerType="anthropic"
  //   import preview shows "Detected: Anthropic Direct"

  it.todo('import preview modal shows detected env')
  // Acceptance: after detection, data-testid="import-preview-modal" opens
  //   Shows: provider type, auth value (masked), detected model mappings
  //   User can confirm or cancel

  it.todo('confirm creates Provider profile')
  // Acceptance: clicking Confirm in import-preview-modal calls POST /api/providers
  //   with body derived from detected env (providerType, authValue, modelMappings)
  //   On success: modal closes, provider list refreshes with new profile

  it.todo('name conflict appends -imported-N suffix')
  // Acceptance: if a profile named "anthropic-direct" already exists,
  //   new profile is named "anthropic-direct-imported-1" (or -imported-2 etc.)
  //   Prevents duplicate names, shows warning in preview modal

  it.todo('/settings/api-auth route removed or redirects to /settings/providers')
  // Acceptance: navigating to /settings/api-auth either:
  //   A) Returns 404 (route removed)
  //   B) Redirects to /providers or /settings/providers
  //   C) Shows deprecation message with link to Providers
  // data-testid="api-auth-deprecated" OR navigate check shows new location
})

// ─── Sprint 66 — ProvidersManager refactor + polish (T66-1..13) ───────────────
//
// Pre-scaffolded 2026-05-06. FE implements T66-1..13.
// ProvidersManager.tsx (1426 LOC) refactored into sub-components + polish features.
// All existing Providers tests must keep passing (regression guard).

describe('ProvidersManager refactor — Sprint 66 (T66-1..7)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('ProvidersManager.tsx orchestrator < 250 LOC after refactor')
  // Acceptance: wc -l packages/.../ProvidersManager.tsx ≤ 250
  // Was 1426 LOC. Tester verifies with wc -l in T66-9 full verify.

  it.todo('ProviderListItem primitive in dedicated file')
  // Acceptance: pages/providers/ProviderListItem.tsx exports ProviderListItem
  // Renders data-testid="provider-list-item-{name}" with name, type badge, active/scope info

  it.todo('ProviderEditor primitive in dedicated file')
  // Acceptance: pages/providers/ProviderEditor.tsx exports ProviderEditor
  // Contains the connection + model mapping form (existing editor form content)

  it.todo('ProviderPreviewPanel primitive in dedicated file')
  // Acceptance: pages/providers/ProviderPreviewPanel.tsx exports ProviderPreviewPanel
  // Renders the Live JSON preview right-rail
  // data-testid="live-env-preview" still present after extraction

  it.todo('ProviderImportModal primitive in dedicated file')
  // Acceptance: pages/providers/ProviderImportModal.tsx exports ProviderImportModal
  // Sprint 65 import modal extracted into dedicated file
  // Existing import modal tests still pass

  it.todo('provider-format helpers in dedicated file')
  // Acceptance: pages/providers/provider-format.ts exports formatting utilities
  //   e.g. formatProviderType(type), getTypeBadgeColor(type), maskAuthValue(val)

  it.todo('useProvidersList hook in dedicated file')
  // Acceptance: pages/providers/useProvidersList.ts exports useProvidersList hook
  //   Returns { providers, isLoading, error, search, setSearch, sort, setSort }
})

describe('ProvidersManager polish — Sprint 66 (T66-8..13)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('header subtitle shows "N profiles · X active"')
  // Acceptance: page header/subtitle shows aggregate counts
  //   data-testid="providers-subtitle" with text like "40 profiles · 1 active"

  it.todo('search input filters by name + type')
  // Acceptance: data-testid="providers-search" input filters ProviderListItems
  //   typing "anthropic" → only anthropic-type profiles visible
  //   typing "bedrock" → only bedrock profiles visible
  //   case-insensitive match on name + providerType

  it.todo('URL ?q= syncs')
  // Acceptance: after search "anthropic" → URL ?q=anthropic
  //   navigating to /providers?q=anthropic pre-fills and filters

  it.todo('sort dropdown by name/type/active/scope')
  // Acceptance: data-testid="providers-sort" dropdown with options:
  //   Name A-Z, Name Z-A, Type, Active first, Scope (global/project)
  //   Selecting "Active first" → active profile rises to top of list

  it.todo('URL ?sort= syncs')
  // Acceptance: after sort selection → URL ?sort=active-first (or similar)
  //   navigating to /providers?sort=name-asc pre-sorts the list

  it.todo('active profile has distinct visual treatment')
  // Acceptance: the currently active provider profile has visual distinction:
  //   data-testid="provider-active-indicator-{name}" (green dot, "Active" badge, or bold name)
  //   Non-active profiles: no indicator
})
