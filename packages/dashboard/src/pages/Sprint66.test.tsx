/**
 * Sprint 66 tests — Providers refactor + polish.
 * T66-2: subcomponents exist (ProviderListItem, provider-format, useProvidersList, ProviderImportModal)
 * T66-4: providers-summary subtitle
 * T66-5: providers-search-input
 * T66-6: providers-sort dropdown
 * T66-7: active profile visual distinction (provider-active testid)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { CommandRegistryProvider } from '../context/CommandRegistryContext'
import { setAuthToken, clearAuthToken } from '../api/client'
import { ProvidersManager } from './ProvidersManager'
import { ProviderListItem } from './providers/ProviderListItem'
import { getProviderTypeColor, sortProfiles, formatTime } from './providers/provider-format'
import type { ProviderProfile } from '../api/client'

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

function makeProfile(partial?: Partial<ProviderProfile>): ProviderProfile {
  return {
    id: 'test-id',
    name: 'test-profile',
    providerType: 'anthropic',
    authType: 'api_key',
    authValue: '',
    modelMappings: { sonnet: '', opus: '', haiku: '' },
    isActive: false,
    scope: 'global',
    createdAt: Date.now(),
    ...partial,
  }
}

const MOCK_PROVIDERS = {
  success: true,
  data: [
    makeProfile({ id: 'p1', name: 'anthropic-direct', isActive: true, providerType: 'anthropic' }),
    makeProfile({ id: 'p2', name: 'bedrock-prod', isActive: false, providerType: 'bedrock' }),
  ],
}
const MOCK_EMPTY = { success: true, data: [] }
const MOCK_SETTINGS_EMPTY = {
  success: true,
  data: { scope: 'user', path: '...', known: { env: {} }, unknownFields: {} },
}

function mockFetch(routes: Record<string, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const path = new URL(url).pathname
      const body = routes[path] ?? { success: true, data: [] }
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve(body),
      })
    }),
  )
}

// ─── T66-2: provider-format.ts ────────────────────────────────────────────────

describe('provider-format — T66-2', () => {
  it('getProviderTypeColor returns non-empty string for all provider types', () => {
    for (const type of ['anthropic', 'bedrock', 'vertex', 'foundry', 'custom', 'unknown']) {
      expect(getProviderTypeColor(type)).toBeTruthy()
    }
  })

  it('getProviderTypeColor returns accent for anthropic', () => {
    expect(getProviderTypeColor('anthropic')).toContain('accent')
  })

  it('sortProfiles sorts by name alphabetically', () => {
    const profiles = [makeProfile({ name: 'z' }), makeProfile({ name: 'a' })]
    const sorted = sortProfiles(profiles, 'name')
    expect(sorted[0]!.name).toBe('a')
    expect(sorted[1]!.name).toBe('z')
  })

  it('sortProfiles puts active first when sort=active', () => {
    const profiles = [
      makeProfile({ id: '1', name: 'inactive', isActive: false }),
      makeProfile({ id: '2', name: 'active', isActive: true }),
    ]
    const sorted = sortProfiles(profiles, 'active')
    expect(sorted[0]!.isActive).toBe(true)
  })

  it('formatTime returns a non-empty string', () => {
    expect(formatTime(Date.now())).toBeTruthy()
  })
})

// ─── T66-2: ProviderListItem ──────────────────────────────────────────────────

describe('ProviderListItem — T66-2', () => {
  it('renders profile-card-{id} testid', () => {
    render(
      <ProviderListItem
        profile={makeProfile({ id: 'abc' })}
        first={true}
        selected={false}
        onClick={() => {}}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('profile-card-abc')).toBeInTheDocument()
  })

  it('renders active-{id} testid when profile is active', () => {
    render(
      <ProviderListItem
        profile={makeProfile({ id: 'xyz', isActive: true })}
        first={true}
        selected={false}
        onClick={() => {}}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('active-xyz')).toBeInTheDocument()
  })

  it('does NOT render active-{id} when profile is not active', () => {
    render(
      <ProviderListItem
        profile={makeProfile({ id: 'xyz', isActive: false })}
        first={true}
        selected={false}
        onClick={() => {}}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.queryByTestId('active-xyz')).not.toBeInTheDocument()
  })

  it('T66-7: renders provider-active testid for active profile', () => {
    render(
      <ProviderListItem
        profile={makeProfile({ id: 'abc', isActive: true })}
        first={true}
        selected={false}
        onClick={() => {}}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.getByTestId('provider-active')).toBeInTheDocument()
  })

  it('T66-7: does NOT render provider-active for inactive profile', () => {
    render(
      <ProviderListItem
        profile={makeProfile({ id: 'abc', isActive: false })}
        first={true}
        selected={false}
        onClick={() => {}}
      />,
      { wrapper: Wrapper },
    )
    expect(screen.queryByTestId('provider-active')).not.toBeInTheDocument()
  })

  it('calls onClick when clicked', async () => {
    const onClick = vi.fn()
    render(
      <ProviderListItem profile={makeProfile()} first={true} selected={false} onClick={onClick} />,
      { wrapper: Wrapper },
    )
    await userEvent.click(screen.getByTestId('profile-card-test-id'))
    expect(onClick).toHaveBeenCalled()
  })
})

// ─── T66-4: ProvidersManager subtitle ────────────────────────────────────────

describe('ProvidersManager — T66-4: subtitle', () => {
  beforeEach(() => {
    setAuthToken('test')
    mockFetch({
      '/api/providers': MOCK_PROVIDERS,
      '/api/settings': MOCK_SETTINGS_EMPTY,
    })
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('renders providers-summary testid', async () => {
    render(<ProvidersManager />, { wrapper: Wrapper })
    await waitFor(() => expect(screen.getByTestId('providers-summary')).toBeInTheDocument())
  })

  it('subtitle contains profile count', async () => {
    render(<ProvidersManager />, { wrapper: Wrapper })
    await waitFor(() =>
      expect(screen.getByTestId('providers-summary').textContent).toMatch(/profile/),
    )
  })

  it('subtitle contains active count', async () => {
    render(<ProvidersManager />, { wrapper: Wrapper })
    await waitFor(() =>
      expect(screen.getByTestId('providers-summary').textContent).toContain('active'),
    )
  })
})

// ─── T66-5/6: Search + sort ───────────────────────────────────────────────────

describe('ProvidersManager — T66-5/6: search + sort', () => {
  beforeEach(() => {
    setAuthToken('test')
    mockFetch({
      '/api/providers': MOCK_PROVIDERS,
      '/api/settings': MOCK_SETTINGS_EMPTY,
    })
  })
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('renders providers-search-input', () => {
    render(<ProvidersManager />, { wrapper: Wrapper })
    expect(screen.getByTestId('providers-search-input')).toBeInTheDocument()
  })

  it('renders providers-sort dropdown', () => {
    render(<ProvidersManager />, { wrapper: Wrapper })
    expect(screen.getByTestId('providers-sort')).toBeInTheDocument()
  })

  it('sort dropdown has 4 options', () => {
    render(<ProvidersManager />, { wrapper: Wrapper })
    const sel = screen.getByTestId('providers-sort') as HTMLSelectElement
    expect(sel.options.length).toBe(4)
  })
})
