/**
 * Sprint 63 tests — Plugins refactor + features.
 * T63-2: subcomponents exist (plugin-format, usePluginSearch, PluginCard, MarketplacesList)
 * T63-4: PluginCard type badge, toggle, marketplace pill
 * T63-5: Header subtitle "N plugins · X enabled · Y marketplaces"
 * T63-6: Search input + type filter
 * T63-7: Manifest viewer modal
 * T63-8: Contents inspector
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { CommandRegistryProvider } from '../context/CommandRegistryContext'
import { setAuthToken, clearAuthToken } from '../api/client'
import { PluginsManager } from './PluginsManager'
import { PluginCard } from './plugins/PluginCard'
import { MarketplacesList } from './plugins/MarketplacesList'
import { getPluginTypeBadge, getPluginTypeLabel, formatContents } from './plugins/plugin-format'
import type { PluginEntry, MarketplaceEntry } from '../api/client'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
}

function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <MemoryRouter>
      <QueryClientProvider client={makeQC()}>
        <CommandRegistryProvider>{children}</CommandRegistryProvider>
      </QueryClientProvider>
    </MemoryRouter>
  )
}

function makePlugin(partial?: Partial<PluginEntry>): PluginEntry {
  return {
    key: 'my-plugin@claude-plugins-official',
    name: 'My Plugin',
    marketplace: 'claude-plugins-official',
    scope: 'user',
    enabled: true,
    ...partial,
  }
}

function makeMarket(partial?: Partial<MarketplaceEntry>): MarketplaceEntry {
  return {
    name: 'my-market',
    scope: 'user',
    source: { type: 'github', repo: 'my-org/plugins' },
    ...partial,
  }
}

const MOCK_RESPONSES = {
  '/api/plugins/marketplaces': {
    success: true,
    data: {
      items: [
        {
          name: 'claude-plugins-official',
          scope: 'builtin',
          source: { type: 'github', repo: 'anthropics/claude-plugins' },
        },
      ],
    },
  },
  '/api/plugins/installed': {
    success: true,
    data: {
      items: [
        {
          key: 'agent-plugin@claude-plugins-official',
          name: 'Agent Plugin',
          marketplace: 'claude-plugins-official',
          scope: 'user',
          enabled: true,
        },
        {
          key: 'skill-plugin@claude-plugins-official',
          name: 'Skill Plugin',
          marketplace: 'claude-plugins-official',
          scope: 'user',
          enabled: false,
        },
      ],
    },
  },
}

function mockFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const path = new URL(url).pathname
      const body = (MOCK_RESPONSES as Record<string, unknown>)[path] ?? {
        success: true,
        data: { items: [] },
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve(body),
      })
    }),
  )
}

// ─── T63-2: plugin-format.ts ──────────────────────────────────────────────────

describe('plugin-format — T63-2', () => {
  it('getPluginTypeBadge returns Agent for agent plugin', () => {
    expect(getPluginTypeLabel('my-agent')).toBe('Agent')
  })

  it('getPluginTypeBadge returns LSP for lsp plugin', () => {
    expect(getPluginTypeLabel('lsp-helper')).toBe('LSP')
  })

  it('getPluginTypeBadge returns Skills for skill plugin', () => {
    expect(getPluginTypeLabel('skill-library')).toBe('Skills')
  })

  it('getPluginTypeBadge returns Hooks for hook plugin', () => {
    expect(getPluginTypeLabel('hook-runner')).toBe('Hooks')
  })

  it('getPluginTypeBadge returns Plugin for unknown type', () => {
    expect(getPluginTypeLabel('unknown-thing')).toBe('Plugin')
  })

  it('getPluginTypeBadge returns badge with color and bg', () => {
    const badge = getPluginTypeBadge('agent-tool')
    expect(badge.color).toBeTruthy()
    expect(badge.bg).toBeTruthy()
  })

  it('formatContents produces readable string', () => {
    const str = formatContents({ skills: 2, agents: 1, hooks: 0, commands: 0, mcpServers: 0 })
    expect(str).toContain('2 skills')
    expect(str).toContain('1 agent')
    expect(str).not.toContain('hooks')
  })

  it('formatContents returns empty string when all zero', () => {
    const str = formatContents({ skills: 0, agents: 0, hooks: 0, commands: 0, mcpServers: 0 })
    expect(str).toBe('')
  })
})

// ─── T63-4: PluginCard ────────────────────────────────────────────────────────

describe('PluginCard — T63-4', () => {
  it('renders data-testid="plugin-card-{name}"', () => {
    render(<PluginCard plugin={makePlugin({ name: 'My Plugin' })} onToggle={() => {}} />, {
      wrapper: Wrapper,
    })
    expect(screen.getByTestId('plugin-card-My Plugin')).toBeInTheDocument()
  })

  it('renders type badge with data-testid="plugin-type-{type}"', () => {
    render(<PluginCard plugin={makePlugin({ name: 'agent-plugin' })} onToggle={() => {}} />, {
      wrapper: Wrapper,
    })
    expect(screen.getByTestId('plugin-type-Agent')).toBeInTheDocument()
  })

  it('renders marketplace pill', () => {
    render(<PluginCard plugin={makePlugin()} onToggle={() => {}} />, { wrapper: Wrapper })
    expect(screen.getByText('claude-plugins-official')).toBeInTheDocument()
  })

  it('calls onToggle when toggle clicked', async () => {
    const onToggle = vi.fn()
    const plugin = makePlugin()
    render(<PluginCard plugin={plugin} onToggle={onToggle} />, { wrapper: Wrapper })
    await userEvent.click(screen.getByRole('switch'))
    expect(onToggle).toHaveBeenCalledWith(plugin, false) // was enabled=true, so toggles to false
  })

  it('toggle shows enabled=true as checked', () => {
    render(<PluginCard plugin={makePlugin({ enabled: true })} onToggle={() => {}} />, {
      wrapper: Wrapper,
    })
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  })

  it('toggle shows enabled=false as not checked', () => {
    render(<PluginCard plugin={makePlugin({ enabled: false })} onToggle={() => {}} />, {
      wrapper: Wrapper,
    })
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
  })
})

// ─── T63-7: Manifest viewer ───────────────────────────────────────────────────

describe('PluginCard — T63-7: manifest viewer', () => {
  it('shows "View manifest" button', () => {
    render(<PluginCard plugin={makePlugin()} onToggle={() => {}} />, { wrapper: Wrapper })
    expect(screen.getByText('View manifest')).toBeInTheDocument()
  })

  it('clicking "View manifest" opens manifest modal', async () => {
    render(<PluginCard plugin={makePlugin()} onToggle={() => {}} />, { wrapper: Wrapper })
    await userEvent.click(screen.getByText('View manifest'))
    expect(screen.getByTestId('plugin-manifest-modal')).toBeInTheDocument()
    expect(screen.getByTestId('plugin-manifest-content')).toBeInTheDocument()
  })

  it('manifest modal closes on backdrop click', async () => {
    render(<PluginCard plugin={makePlugin()} onToggle={() => {}} />, { wrapper: Wrapper })
    await userEvent.click(screen.getByText('View manifest'))
    expect(screen.getByTestId('plugin-manifest-modal')).toBeInTheDocument()
    // Click backdrop
    const modal = screen.getByTestId('plugin-manifest-modal')
    await userEvent.click(modal)
    expect(screen.queryByTestId('plugin-manifest-modal')).not.toBeInTheDocument()
  })
})

// ─── T63-2: MarketplacesList ──────────────────────────────────────────────────

describe('MarketplacesList — T63-2', () => {
  it('renders marketplaces-section testid', () => {
    render(
      <MarketplacesList
        marketplaces={[makeMarket()]}
        isLoading={false}
        onAdd={() => {}}
        onDelete={() => {}}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('marketplaces-section')).toBeInTheDocument()
  })

  it('renders marketplace-card-{name} per marketplace', () => {
    render(
      <MarketplacesList
        marketplaces={[makeMarket({ name: 'test-market' })]}
        isLoading={false}
        onAdd={() => {}}
        onDelete={() => {}}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('marketplace-card-test-market')).toBeInTheDocument()
  })

  it('shows empty state when no marketplaces', () => {
    render(
      <MarketplacesList marketplaces={[]} isLoading={false} onAdd={() => {}} onDelete={() => {}} />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('marketplaces-empty')).toBeInTheDocument()
  })

  it('reserved marketplace has disabled delete button', () => {
    render(
      <MarketplacesList
        marketplaces={[makeMarket({ name: 'claude-plugins-official', scope: 'builtin' })]}
        isLoading={false}
        onAdd={() => {}}
        onDelete={() => {}}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('delete-marketplace-claude-plugins-official')).toBeDisabled()
  })
})

// ─── T63-5: PluginsManager subtitle ──────────────────────────────────────────

describe('PluginsManager — T63-5: header subtitle', () => {
  beforeEach(() => {
    setAuthToken('test')
    mockFetch()
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('renders plugin-summary testid', async () => {
    render(<PluginsManager />, { wrapper: Wrapper })
    await waitFor(() => expect(screen.getByTestId('plugin-summary')).toBeInTheDocument())
    expect(screen.getByTestId('plugin-summary').textContent).toMatch(/plugin/)
  })

  it('subtitle includes "enabled" count', async () => {
    render(<PluginsManager />, { wrapper: Wrapper })
    await waitFor(() => expect(screen.getByTestId('plugin-summary')).toBeInTheDocument())
    expect(screen.getByTestId('plugin-summary').textContent).toContain('enabled')
  })
})

// ─── T63-6: PluginsManager search ────────────────────────────────────────────

describe('PluginsManager — T63-6: search + filter', () => {
  beforeEach(() => {
    setAuthToken('test')
    mockFetch()
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('renders search input', () => {
    render(<PluginsManager />, { wrapper: Wrapper })
    expect(screen.getByTestId('plugin-search-input')).toBeInTheDocument()
  })

  it('renders type filter dropdown', () => {
    render(<PluginsManager />, { wrapper: Wrapper })
    expect(screen.getByTestId('plugin-type-filter')).toBeInTheDocument()
  })
})
