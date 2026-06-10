/**
 * usePaletteShortcut tests — Sprint 6 / T31.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { usePaletteShortcut } from './usePaletteShortcut'

function pressKey(key: string, modifiers: Partial<KeyboardEventInit> = {}) {
  document.dispatchEvent(new KeyboardEvent('keydown', { key, ...modifiers, bubbles: true }))
}

describe('usePaletteShortcut', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('starts closed', () => {
    const { result } = renderHook(() => usePaletteShortcut())
    expect(result.current.isOpen).toBe(false)
  })

  it('opens on ⌘K (metaKey)', () => {
    const { result } = renderHook(() => usePaletteShortcut())

    act(() => pressKey('k', { metaKey: true }))
    expect(result.current.isOpen).toBe(true)
  })

  it('opens on Ctrl+K (ctrlKey)', () => {
    const { result } = renderHook(() => usePaletteShortcut())

    act(() => pressKey('k', { ctrlKey: true }))
    expect(result.current.isOpen).toBe(true)
  })

  it('toggles on repeated ⌘K', () => {
    const { result } = renderHook(() => usePaletteShortcut())

    act(() => pressKey('k', { metaKey: true }))
    expect(result.current.isOpen).toBe(true)

    act(() => pressKey('k', { metaKey: true }))
    expect(result.current.isOpen).toBe(false)
  })

  it('does not open on plain K (no modifier)', () => {
    const { result } = renderHook(() => usePaletteShortcut())

    act(() => pressKey('k'))
    expect(result.current.isOpen).toBe(false)
  })

  it('does not open on ⌘J (wrong key)', () => {
    const { result } = renderHook(() => usePaletteShortcut())

    act(() => pressKey('j', { metaKey: true }))
    expect(result.current.isOpen).toBe(false)
  })

  it('does not open on ⌘⇧K (shift held)', () => {
    const { result } = renderHook(() => usePaletteShortcut())

    act(() => pressKey('k', { metaKey: true, shiftKey: true }))
    expect(result.current.isOpen).toBe(false)
  })

  it('open() and close() work imperatively', () => {
    const { result } = renderHook(() => usePaletteShortcut())

    act(() => result.current.open())
    expect(result.current.isOpen).toBe(true)

    act(() => result.current.close())
    expect(result.current.isOpen).toBe(false)
  })

  it('cleans up event listener on unmount (no listener after unmount)', () => {
    const addSpy = vi.spyOn(document, 'addEventListener')
    const removeSpy = vi.spyOn(document, 'removeEventListener')

    const { unmount } = renderHook(() => usePaletteShortcut())

    // After unmount, the keydown listener should be removed
    unmount()

    expect(removeSpy).toHaveBeenCalledWith('keydown', expect.any(Function))
    addSpy.mockRestore()
    removeSpy.mockRestore()
  })
})
