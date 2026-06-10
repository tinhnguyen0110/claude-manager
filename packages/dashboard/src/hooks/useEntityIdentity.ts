/**
 * useEntityIdentity<T> — preserves load-time entity identity.
 *
 * Prevents identity bugs when editing entities located by their load-time value
 * (e.g. filename before rename, hook ID before update).
 *
 * `origin` is the stable entity identifier. Use it for API calls so you can
 * find the entity even after the user has edited its name locally.
 * `save()` advances origin to current (call after a successful API persist).
 * `reset()` reverts current to origin.
 *
 * @example
 * const { origin, current, isDirty, save, reset, setCurrent } =
 *   useEntityIdentity(hook.name)
 */
import { useCallback, useState } from 'react'

export interface EntityIdentity<T> {
  /** Load-time value — the entity's stable identifier. Changes only on save(). */
  readonly origin: T
  /** Current (possibly edited) value. */
  readonly current: T
  /** True when current !== origin (equality via Object.is). */
  readonly isDirty: boolean
  /** Update current without committing to origin. */
  setCurrent: (val: T) => void
  /** Commit current → origin. Call after a successful API save. */
  save: () => void
  /** Revert current → origin. */
  reset: () => void
}

export function useEntityIdentity<T>(initial: T): EntityIdentity<T> {
  // origin uses state so that save() triggers a re-render (isDirty updates)
  const [origin, setOrigin] = useState<T>(initial)
  const [current, setCurrent] = useState<T>(initial)

  const isDirty = !Object.is(current, origin)

  const save = useCallback(() => {
    setOrigin(current)
  }, [current])

  const reset = useCallback(() => {
    setCurrent(origin)
  }, [origin])

  return { origin, current, isDirty, setCurrent, save, reset }
}
