import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Shell, NAV } from './Shell'

// Sprint 8 / T_42 F2: Shell now reads live status via useShellStatus(),
// which requires a QueryClient. Wrap with a fresh, retry-disabled client.
function renderShell(children = <div data-testid="content">content</div>) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/']}>
        <Shell>{children}</Shell>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Shell', () => {
  it('renders with data-testid=app-shell', () => {
    renderShell()
    expect(screen.getByTestId('app-shell')).toBeInTheDocument()
  })

  it('renders titlebar with CCM branding', () => {
    renderShell()
    expect(screen.getByTestId('app-shell')).toHaveTextContent('CCM')
  })

  it('renders statusbar', () => {
    renderShell()
    expect(screen.getByTestId('statusbar')).toBeInTheDocument()
  })

  it('renders children in main content area', () => {
    renderShell(<div data-testid="my-child">hello</div>)
    expect(screen.getByTestId('my-child')).toBeInTheDocument()
  })

  it('renders all workspace nav items', () => {
    renderShell()
    // Each NavItem from NAV should have a data-testid
    const navItems = NAV.filter(
      (n): n is Extract<typeof n, { id: string }> => 'id' in n && n.id !== undefined,
    )
    for (const item of navItems) {
      expect(screen.getByTestId(`nav-item-${item.id}`)).toBeInTheDocument()
    }
  })

  it('renders custom search text', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    })
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Shell search="custom-search-query">
            <div />
          </Shell>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(screen.getByTestId('titlebar-search')).toHaveTextContent('custom-search-query')
  })

  it('renders custom statusRight content', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    })
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Shell statusRight={<span data-testid="custom-status">rate limit</span>}>
            <div />
          </Shell>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(screen.getByTestId('custom-status')).toBeInTheDocument()
  })

  it('falls back to default statusbar content when statusRight is not provided', () => {
    renderShell()
    expect(screen.getByTestId('statusbar')).toHaveTextContent('active sessions')
  })

  // Sprint 8 / T_42 F2: live nav badge replaces static `live: true`.
  // Pulse only renders when activeSessions > 0; with no QueryClient data
  // available, useShellStatus returns 0, so the badge is absent.
  it('does NOT render live badge on sessions nav item when no active sessions', () => {
    renderShell()
    expect(screen.queryByTestId('nav-live-sessions')).not.toBeInTheDocument()
  })
})
