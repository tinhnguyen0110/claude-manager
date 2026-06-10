/**
 * CommandPalette — ⌘K universal jump surface.
 *
 * Mount once inside Shell (below CommandRegistryProvider).
 * Reads commands from CommandRegistryContext + registers default navigation.
 *
 * Accessibility (via cmdk + Radix Dialog):
 * - role="dialog" + aria-modal="true" (cmdk Command.Dialog)
 * - Focus trap + restore on close (Radix Dialog)
 * - Escape key closes (Radix Dialog built-in)
 * - Click backdrop closes (Radix Dialog built-in)
 * - Full keyboard navigation: arrow keys, type-to-filter, Enter to select
 * - Reduced motion: @media (prefers-reduced-motion) in globals.css
 */

import { Command } from 'cmdk'
import { useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon, NAV } from '../Shell'
import {
  useCommands,
  useCommandRegistry,
  type Command as CommandDef,
} from '../context/CommandRegistryContext'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CommandPaletteProps {
  open: boolean
  onClose: () => void
}

// ─── Group helpers ────────────────────────────────────────────────────────────

function groupCommands(commands: CommandDef[]): Map<string, CommandDef[]> {
  const groups = new Map<string, CommandDef[]>()
  for (const cmd of commands) {
    const group = cmd.group ?? 'navigation'
    const bucket = groups.get(group)
    if (bucket != null) {
      bucket.push(cmd)
    } else {
      groups.set(group, [cmd])
    }
  }
  return groups
}

// ─── Default navigation command registration ──────────────────────────────────

/** Registers all 17 NAV items as 'navigation' commands. Cleans up on unmount. */
function useDefaultNavigation() {
  const navigate = useNavigate()
  const { register, unregister } = useCommandRegistry()

  useEffect(() => {
    const navItems = NAV.filter(
      (n): n is Extract<typeof n, { id: string }> => 'id' in n && n.id !== undefined,
    )

    navItems.forEach((item) => {
      register({
        id: `nav:${item.id}`,
        label: item.label,
        group: 'navigation',
        icon: item.icon,
        keywords: [item.path, item.id],
        run: () => navigate(item.path),
      })
    })

    return () => {
      navItems.forEach((item) => unregister(`nav:${item.id}`))
    }
    // navigate is stable from React Router; register/unregister are stable from useCallback
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate, register, unregister])
}

// ─── Component ────────────────────────────────────────────────────────────────

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  useDefaultNavigation()

  const commands = useCommands()
  const grouped = useMemo(() => groupCommands(commands), [commands])

  // Graceful empty state — don't crash if zero commands registered
  const hasCommands = commands.length > 0

  return (
    <Command.Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      label="Command palette"
      aria-describedby={undefined}
      data-testid="command-palette"
    >
      <Command.Input
        data-testid="command-palette-input"
        placeholder="Jump to screen or command…"
        autoFocus
      />

      <Command.List data-testid="command-palette-list">
        <Command.Empty data-testid="command-palette-empty">
          {hasCommands ? 'No matching commands.' : 'No commands registered.'}
        </Command.Empty>

        {Array.from(grouped.entries()).map(([group, items]) => (
          <Command.Group key={group} heading={group} data-testid={`command-group-${group}`}>
            {items.map((cmd) => (
              <Command.Item
                key={cmd.id}
                value={[cmd.label, ...(cmd.keywords ?? [])].join(' ')}
                onSelect={() => {
                  onClose()
                  // Defer run so palette closes before the action fires
                  setTimeout(() => cmd.run(), 0)
                }}
                data-testid={`command-item-${cmd.id}`}
              >
                {cmd.icon != null && (
                  <Icon name={cmd.icon as Parameters<typeof Icon>[0]['name']} size={13} />
                )}
                <span>{cmd.label}</span>
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>

      <div data-testid="command-palette-footer" aria-hidden="true">
        <span>
          <kbd>↑↓</kbd> navigate
        </span>
        <span>
          <kbd>↵</kbd> select
        </span>
        <span>
          <kbd>Esc</kbd> close
        </span>
      </div>
    </Command.Dialog>
  )
}
