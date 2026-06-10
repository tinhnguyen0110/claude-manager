/**
 * usePaletteShortcut — ⌘K / Ctrl+K keyboard listener.
 *
 * Mount once at the Shell level. Returns a boolean open state + setter.
 * Cleans up event listener on unmount. Does not fire when palette is
 * already open (Escape handling is owned by the palette itself via cmdk).
 */

import { useCallback, useEffect, useState } from 'react'

export interface PaletteShortcutResult {
  isOpen: boolean
  open: () => void
  close: () => void
  toggle: () => void
}

export function usePaletteShortcut(): PaletteShortcutResult {
  const [isOpen, setIsOpen] = useState(false)

  const open = useCallback(() => setIsOpen(true), [])
  const close = useCallback(() => setIsOpen(false), [])
  const toggle = useCallback(() => setIsOpen((v) => !v), [])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // ⌘K on Mac, Ctrl+K elsewhere — ignore if a modifier other than meta/ctrl is held
      const isMacShortcut = e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && e.key === 'k'
      const isWinShortcut = e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.key === 'k'

      if (!isMacShortcut && !isWinShortcut) return

      e.preventDefault()
      e.stopPropagation()
      toggle()
    }

    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [toggle])

  return { isOpen, open, close, toggle }
}
