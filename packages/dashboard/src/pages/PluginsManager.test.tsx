/**
 * Sprint 22 T22-4 — PluginsManager.tsx vitest (Gate 2 implementation).
 *
 * Pre-scaffolded by tester (Gate 0, 2026-05-03). Gate 2 impl filled by FE.
 *
 * Route: /plugins
 * Component: PluginsManager — marketplaces section + installed plugins section
 *
 * Key design (dual-section page, different from Sprints 19-21):
 *   Section 1 — Marketplaces: list + add + delete (source = GitHub repo)
 *   Section 2 — Installed plugins: list + toggle enable/disable
 *
 * Reserved: 'claude-plugins-official' → Delete disabled (UX guard)
 * Validation: plugin install format = <plugin-name>@<marketplace-name>
 *
 * API shape:
 *   GET /api/plugins/marketplaces?scope=all
 *   GET /api/plugins/installed?scope=all
 *   PUT /api/plugins/marketplaces/:scope/:name (source.type + source.repo)
 *   PUT /api/plugins/installed/:scope/:key (enabled: bool)
 *   DELETE /api/plugins/marketplaces/:scope/:name (403 if claude-plugins-official)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CommandRegistryProvider } from '../context/CommandRegistryContext'
import { setAuthToken, clearAuthToken } from '../api/client'
import { PluginsManager } from './PluginsManager'

const MOCK_MARKETPLACES = {
  success: true,
  data: {
    items: [
      {
        name: 'claude-plugins-official',
        scope: 'builtin',
        source: { type: 'github', repo: 'anthropics/claude-plugins' },
      },
      { name: 'my-market', scope: 'user', source: { type: 'github', repo: 'my-org/my-plugins' } },
      { name: 'team-market', scope: 'project', source: { type: 'github', repo: 'team/plugins' } },
    ],
  },
}

const MOCK_PLUGINS = {
  success: true,
  data: {
    items: [
      {
        key: 'intent-mirror@claude-plugins-official',
        name: 'Intent Mirror',
        marketplace: 'claude-plugins-official',
        scope: 'user',
        enabled: true,
      },
      {
        key: 'create-team@claude-plugins-official',
        name: 'Create Team',
        marketplace: 'claude-plugins-official',
        scope: 'user',
        enabled: false,
      },
    ],
  },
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

function renderManager(qc?: QueryClient) {
  const client = qc ?? makeQC()
  return render(
    <QueryClientProvider client={client}>
      <CommandRegistryProvider>
        <MemoryRouter initialEntries={['/plugins']}>
          <Routes>
            <Route path="/plugins" element={<PluginsManager />} />
          </Routes>
        </MemoryRouter>
      </CommandRegistryProvider>
    </QueryClientProvider>,
  )
}

// ─── Sprint 22 — Plugins Manager FE tests ────────────────────────────────────

describe('PluginsManager — marketplaces + installed plugins', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('lists marketplaces with name, GitHub repo, scope badge', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/plugins/marketplaces': { body: MOCK_MARKETPLACES },
        '/api/plugins/installed': { body: MOCK_PLUGINS },
      }),
    )
    renderManager()
    await waitFor(() => {
      expect(screen.getByTestId('marketplace-card-claude-plugins-official')).toBeInTheDocument()
      expect(screen.getByTestId('marketplace-card-my-market')).toBeInTheDocument()
      expect(screen.getByTestId('marketplace-card-team-market')).toBeInTheDocument()
    })
    // Shows repo
    expect(screen.getByTestId('marketplace-card-my-market').textContent).toContain(
      'my-org/my-plugins',
    )
    // Shows scope badges
    expect(screen.getByTestId('marketplace-card-my-market').textContent).toContain('user')
    expect(screen.getByTestId('marketplace-card-team-market').textContent).toContain('project')
  })

  it('claude-plugins-official shows reserved badge and Delete button is disabled', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/plugins/marketplaces': { body: MOCK_MARKETPLACES },
        '/api/plugins/installed': { body: MOCK_PLUGINS },
      }),
    )
    renderManager()
    await waitFor(() =>
      expect(screen.getByTestId('marketplace-card-claude-plugins-official')).toBeInTheDocument(),
    )
    // Built-in badge
    expect(screen.getByTestId('marketplace-card-claude-plugins-official').textContent).toContain(
      'Built-in',
    )
    // Delete button disabled
    const deleteBtn = screen.getByTestId('delete-marketplace-claude-plugins-official')
    expect(deleteBtn).toBeDisabled()
    // Other marketplace Delete enabled
    expect(screen.getByTestId('delete-marketplace-my-market')).not.toBeDisabled()
  })

  it('lists installed plugins with name, marketplace badge, enable toggle state', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/plugins/marketplaces': { body: MOCK_MARKETPLACES },
        '/api/plugins/installed': { body: MOCK_PLUGINS },
      }),
    )
    renderManager()
    await waitFor(() => {
      expect(
        screen.getByTestId('plugin-row-intent-mirror@claude-plugins-official'),
      ).toBeInTheDocument()
      expect(
        screen.getByTestId('plugin-row-create-team@claude-plugins-official'),
      ).toBeInTheDocument()
    })
    // Toggle states via aria-checked
    const intentToggle = screen.getByTestId('plugin-toggle-intent-mirror@claude-plugins-official')
    const createToggle = screen.getByTestId('plugin-toggle-create-team@claude-plugins-official')
    expect(intentToggle).toHaveAttribute('aria-checked', 'true')
    expect(createToggle).toHaveAttribute('aria-checked', 'false')
  })

  it('plugin enable toggle calls PUT /installed/:key with {enabled: bool}', async () => {
    const fetchSpy = mockFetch({
      '/api/plugins/marketplaces': { body: MOCK_MARKETPLACES },
      '/api/plugins/installed': { body: MOCK_PLUGINS },
      'PUT:/api/plugins/installed/user/intent-mirror%40claude-plugins-official': {
        body: {
          success: true,
          data: {
            key: 'intent-mirror@claude-plugins-official',
            name: 'Intent Mirror',
            marketplace: 'claude-plugins-official',
            scope: 'user',
            enabled: false,
          },
        },
      },
    })
    vi.stubGlobal('fetch', fetchSpy)
    renderManager()
    await waitFor(() =>
      expect(
        screen.getByTestId('plugin-toggle-intent-mirror@claude-plugins-official'),
      ).toBeInTheDocument(),
    )
    // Verify initial state is enabled
    expect(
      screen.getByTestId('plugin-toggle-intent-mirror@claude-plugins-official'),
    ).toHaveAttribute('aria-checked', 'true')
    // Click to toggle → fires PUT
    await userEvent.click(screen.getByTestId('plugin-toggle-intent-mirror@claude-plugins-official'))
    // Verify PUT /installed/:scope/:key was fired
    await waitFor(() => {
      const puts = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
        (args) =>
          String(args[0]).includes('/api/plugins/installed/user/') && args[1]?.method === 'PUT',
      )
      expect(puts.length).toBeGreaterThanOrEqual(1)
    })
    // Verify PUT body contains {enabled: false}
    const putCall = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).find(
      (args) =>
        String(args[0]).includes('/api/plugins/installed/user/') && args[1]?.method === 'PUT',
    )
    expect(putCall).toBeTruthy()
    const body = JSON.parse(putCall![1]!.body as string) as { enabled: boolean }
    expect(body.enabled).toBe(false)
  })

  it('install form: unknown marketplace → field-level error, no PUT fired', async () => {
    const fetchSpy = mockFetch({
      '/api/plugins/marketplaces': { body: MOCK_MARKETPLACES },
      '/api/plugins/installed': { body: MOCK_PLUGINS },
    })
    vi.stubGlobal('fetch', fetchSpy)
    renderManager()
    await waitFor(() => expect(screen.getByTestId('install-spec-input')).toBeInTheDocument())
    await userEvent.type(screen.getByTestId('install-spec-input'), 'my-plugin@unknown-market')
    await userEvent.click(screen.getByTestId('install-btn'))
    await waitFor(() => expect(screen.getByTestId('install-error')).toBeInTheDocument())
    expect(screen.getByTestId('install-error').textContent).toContain('Marketplace not found')
    // No PUT fired
    const puts = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
      (args) => args[1]?.method === 'PUT',
    )
    expect(puts.length).toBe(0)
  })

  it('install form: valid <plugin>@<marketplace> format → PUT called, no error', async () => {
    const fetchSpy = mockFetch({
      '/api/plugins/marketplaces': { body: MOCK_MARKETPLACES },
      '/api/plugins/installed': { body: MOCK_PLUGINS },
      'PUT:/api/plugins/installed/user/my-plugin%40my-market': {
        body: {
          success: true,
          data: {
            key: 'my-plugin@my-market',
            name: 'my-plugin',
            marketplace: 'my-market',
            scope: 'user',
            enabled: true,
          },
        },
      },
    })
    vi.stubGlobal('fetch', fetchSpy)
    renderManager()
    await waitFor(() => expect(screen.getByTestId('install-spec-input')).toBeInTheDocument())
    await userEvent.type(screen.getByTestId('install-spec-input'), 'my-plugin@my-market')
    await userEvent.click(screen.getByTestId('install-btn'))
    await waitFor(() => {
      const puts = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
        (args) =>
          String(args[0]).includes('/api/plugins/installed/user/') && args[1]?.method === 'PUT',
      )
      expect(puts.length).toBeGreaterThanOrEqual(1)
    })
    // No error shown
    expect(screen.queryByTestId('install-error')).not.toBeInTheDocument()
  })
})

// ─── Sprint 63 — PluginsManager refactor + features (T63-1..13) ───────────────
//
// Pre-scaffolded 2026-05-06. FE implements T63-1..13.
// PluginsManager.tsx refactored into sub-components + new search/filter/viewer features.
// All existing PluginsManager tests must keep passing (regression guard).

describe('PluginsManager refactor — Sprint 63 (T63-1..5)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('PluginsManager.tsx orchestrator < 250 LOC after refactor')
  // Acceptance: wc -l packages/.../PluginsManager.tsx ≤ 250
  // Tester verifies with wc -l in T63-10 full verify.

  it.todo('PluginCard primitive in dedicated file')
  // Acceptance: pages/plugins/PluginCard.tsx exports PluginCard
  // Renders data-testid="plugin-card-{name}" with type badge, version, marketplace pill

  it.todo('MarketplacesList primitive in dedicated file')
  // Acceptance: pages/plugins/MarketplacesList.tsx exports MarketplacesList
  // Renders data-testid="marketplace-list" with marketplace rows + add/remove buttons

  it.todo('plugin-format helpers in dedicated file')
  // Acceptance: pages/plugins/plugin-format.ts exports formatting utilities
  //   e.g. formatPluginType(type), getTypeBadgeColor(type), pluginDescription(plugin)

  it.todo('usePluginSearch hook in dedicated file')
  // Acceptance: pages/plugins/usePluginSearch.ts exports usePluginSearch hook
  //   Returns { plugins, filteredPlugins, search, setSearch, typeFilter, setTypeFilter }
})

describe('PluginCard — Sprint 63 features (T63-6..8)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('PluginCard shows type badge color-coded by type')
  // Acceptance: plugin-card-{name} has data-testid="plugin-type-badge-{name}"
  //   LSP → blue badge, Agent → orange, Skills → green, Hooks → purple, MCP → teal
  //   Each type has a distinct color class

  it.todo('PluginCard shows version + marketplace pill')
  // Acceptance: plugin-card-{name} shows:
  //   data-testid="plugin-version-{name}" with version string (e.g. "1.2.3")
  //   data-testid="plugin-marketplace-{name}" with marketplace name

  it.todo('Header subtitle aggregates "N plugins · X enabled · Y marketplaces"')
  // Acceptance: page header or subtitle element shows aggregate counts
  //   data-testid="plugins-subtitle" with text like "4 plugins · 3 enabled · 3 marketplaces"
})

describe('PluginsManager search + filter — Sprint 63 (T63-9..11)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('Search input filters by name/description')
  // Acceptance: data-testid="plugins-search" input filters rendered PluginCards
  //   typing "figma" → only figma plugin card visible
  //   typing "lsp" → only LSP plugin cards visible (by name or description match)

  it.todo('Type filter dropdown filters by LSP/Agent/Skills/Hooks/MCP')
  // Acceptance: data-testid="plugins-type-filter" dropdown with options:
  //   All / LSP / Agent / Skills / Hooks / MCP
  //   Selecting "LSP" → only LSP type plugins shown
  //   Selecting "All" → all plugins shown

  it.todo('URL ?q=&type= sync')
  // Acceptance: after search "figma" → URL ?q=figma
  //   after type filter "LSP" → URL ?type=LSP (or ?q=figma&type=LSP combined)
  //   Navigating to /plugins?type=Agent pre-filters to Agent type
})

describe('PluginsManager inspector — Sprint 63 (T63-12..13)', () => {
  afterEach(() => vi.restoreAllMocks())

  it.todo('Manifest viewer modal shows plugin.json content')
  // Acceptance: each PluginCard has data-testid="plugin-manifest-btn-{name}"
  //   clicking opens data-testid="plugin-manifest-modal" showing plugin.json content
  //   Content is formatted JSON or readable summary

  it.todo('Contents inspector shows counts (skills/agents/hooks)')
  // Acceptance: inside plugin-manifest-modal or on PluginCard,
  //   data-testid="plugin-contents-{name}" shows breakdown:
  //   "2 skills · 1 agent · 3 hooks" or similar content summary
  //   Based on plugin manifest contents field
})
