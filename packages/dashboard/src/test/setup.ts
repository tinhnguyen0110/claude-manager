import '@testing-library/jest-dom'
import { vi } from 'vitest'

// Suppress Radix UI Dialog a11y warnings in tests:
// cmdk sets aria-label but Radix still emits DialogTitle/Description warnings.
// These are informational-only — cmdk's label prop satisfies the a11y contract.
const originalError = console.error.bind(console)
vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
  const msg = typeof args[0] === 'string' ? args[0] : ''
  if (
    msg.includes('DialogTitle') ||
    msg.includes('Missing `Description`') ||
    msg.includes('aria-describedby')
  )
    return
  originalError(...args)
})

// ─── jsdom polyfills required by Radix UI + cmdk ─────────────────────────────

/** ResizeObserver — used by cmdk Command.List for virtualization */
if (typeof ResizeObserver === 'undefined') {
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

/** Pointer events — jsdom doesn't implement them; Radix UI uses them for dismiss */
if (typeof window.PointerEvent === 'undefined') {
  class PointerEvent extends MouseEvent {
    constructor(type: string, props?: PointerEventInit) {
      super(type, props)
    }
  }
  window.PointerEvent = PointerEvent as typeof window.PointerEvent
}

/** scrollIntoView — jsdom stub (used by cmdk during keyboard nav) */
if (!HTMLElement.prototype.scrollIntoView) {
  HTMLElement.prototype.scrollIntoView = () => {}
}
