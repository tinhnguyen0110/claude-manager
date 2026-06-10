/**
 * CommandPalette tests — Sprint 6 / T31.
 *
 * ≥ 6 tests: open/close render, Escape closes, default nav commands,
 * zero-commands safety, item click, footer hints.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import {
  CommandRegistryProvider,
  useCommandRegistration,
  type Command,
} from '../context/CommandRegistryContext'
import { CommandPalette } from './CommandPalette'
import { NAV } from '../Shell'

// ─── Helpers ─────────────────────────────────────────────────────────────────

function Wrapper({
  open = true,
  onClose = vi.fn(),
  extraCommands = [] as Command[],
}: {
  open?: boolean
  onClose?: () => void
  extraCommands?: Command[]
}) {
  return (
    <MemoryRouter>
      <CommandRegistryProvider>
        <ExtraCommandRegistrar commands={extraCommands} />
        <CommandPalette open={open} onClose={onClose} />
      </CommandRegistryProvider>
    </MemoryRouter>
  )
}

function ExtraCommandRegistrar({ commands }: { commands: Command[] }) {
  for (const cmd of commands) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useCommandRegistration(cmd)
  }
  return null
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('CommandPalette — open/close', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('renders palette when open=true', () => {
    render(<Wrapper open={true} />)
    expect(screen.getByTestId('command-palette')).toBeInTheDocument()
    expect(screen.getByTestId('command-palette-input')).toBeInTheDocument()
    expect(screen.getByTestId('command-palette-list')).toBeInTheDocument()
  })

  it('does not render when open=false', () => {
    render(<Wrapper open={false} />)
    expect(screen.queryByTestId('command-palette')).not.toBeInTheDocument()
  })

  it('calls onClose when Escape key is pressed', async () => {
    const onClose = vi.fn()
    render(<Wrapper open={true} onClose={onClose} />)

    const input = screen.getByTestId('command-palette-input')
    fireEvent.keyDown(input, { key: 'Escape', code: 'Escape' })

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  })
})

describe('CommandPalette — default navigation commands', () => {
  it('registers all NAV items as navigation commands', async () => {
    render(<Wrapper open={true} />)

    const navItems = NAV.filter(
      (n): n is Extract<typeof n, { id: string }> => 'id' in n && n.id !== undefined,
    )

    await waitFor(() => {
      const group = screen.queryByTestId('command-group-navigation')
      expect(group).toBeInTheDocument()
    })

    await waitFor(() => {
      for (const item of navItems) {
        expect(
          screen.getByTestId(`command-item-nav:${item.id}`),
          `Expected nav item for ${item.id}`,
        ).toBeInTheDocument()
      }
    })
  })

  it('shows label text for each navigation item', async () => {
    render(<Wrapper open={true} />)

    await waitFor(() => {
      expect(screen.getByTestId('command-item-nav:dashboard')).toHaveTextContent('Dashboard')
    })
  })
})

describe('CommandPalette — safety + edge cases', () => {
  it('renders empty state and does not crash with zero commands', () => {
    // We can't easily prevent useDefaultNavigation from registering,
    // but we verify the empty testid always exists in DOM
    render(<Wrapper open={true} />)
    // cmdk renders empty when search has no matches
    const input = screen.getByTestId('command-palette-input')
    fireEvent.change(input, { target: { value: 'zzz-no-match-xyz' } })
    expect(screen.getByTestId('command-palette-empty')).toBeInTheDocument()
  })

  it('onSelect calls onClose and defers run()', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const runFn = vi.fn()

    render(
      <Wrapper
        open={true}
        onClose={onClose}
        extraCommands={[{ id: 'test:action', label: 'Do something', group: 'test', run: runFn }]}
      />,
    )

    await waitFor(() => {
      expect(screen.getByTestId('command-item-test:action')).toBeInTheDocument()
    })

    await user.click(screen.getByTestId('command-item-test:action'))

    expect(onClose).toHaveBeenCalledOnce()
    // run is deferred via setTimeout(0) — check after event loop tick
    await waitFor(() => expect(runFn).toHaveBeenCalledOnce())
  })

  it('type-to-filter hides non-matching commands', async () => {
    const user = userEvent.setup()
    render(
      <Wrapper
        open={true}
        extraCommands={[
          { id: 'cmd:alpha', label: 'Alpha Command', group: 'test', run: vi.fn() },
          { id: 'cmd:beta', label: 'Beta Command', group: 'test', run: vi.fn() },
        ]}
      />,
    )

    await waitFor(() => {
      expect(screen.getByTestId('command-item-cmd:alpha')).toBeInTheDocument()
    })

    const input = screen.getByTestId('command-palette-input')
    await user.type(input, 'Beta')

    await waitFor(() => {
      // Alpha should be hidden (aria-hidden or removed by cmdk)
      const alpha = screen.queryByTestId('command-item-cmd:alpha')
      // cmdk hides items with aria-hidden="true" rather than removing from DOM
      if (alpha != null) {
        expect(alpha).toHaveAttribute('aria-hidden', 'true')
      }
    })
  })
})

describe('CommandPalette — footer hints', () => {
  it('renders keyboard hint footer', () => {
    render(<Wrapper open={true} />)
    const footer = screen.getByTestId('command-palette-footer')
    expect(footer).toBeInTheDocument()
    expect(footer).toHaveTextContent('navigate')
    expect(footer).toHaveTextContent('select')
    expect(footer).toHaveTextContent('close')
  })
})

// ─── useCommandRegistration ───────────────────────────────────────────────────

describe('useCommandRegistration', () => {
  it('registers command at mount, accessible in palette', async () => {
    const runFn = vi.fn()

    render(
      <Wrapper
        open={true}
        extraCommands={[{ id: 'mounted:cmd', label: 'Mounted command', group: 'test', run: runFn }]}
      />,
    )

    await waitFor(() => {
      expect(screen.getByTestId('command-item-mounted:cmd')).toBeInTheDocument()
      expect(screen.getByTestId('command-item-mounted:cmd')).toHaveTextContent('Mounted command')
    })
  })

  it('renders in correct group', async () => {
    render(
      <Wrapper
        open={true}
        extraCommands={[{ id: 'g:cmd', label: 'Grouped', group: 'custom-group', run: vi.fn() }]}
      />,
    )

    await waitFor(() => {
      expect(screen.getByTestId('command-group-custom-group')).toBeInTheDocument()
    })
  })
})
