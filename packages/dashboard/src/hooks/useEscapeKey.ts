/**
 * useEscapeKey — bind Escape key to close a modal/dialog (Sprint 10 T10-8).
 *
 * Fires onClose when the user presses Escape.
 * Respects `enabled` to skip binding when modal is unmounted or inactive.
 * TypedConfirmDialog has its own Escape handler — this hook is for other modals.
 *
 * @example
 *   function MyModal({ onClose }: { onClose: () => void }) {
 *     useEscapeKey(onClose)
 *     return <div role="dialog" ...>...</div>
 *   }
 */
import { useEffect } from 'react'

export function useEscapeKey(onClose: () => void, enabled = true): void {
  useEffect(() => {
    if (!enabled) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose, enabled])
}
