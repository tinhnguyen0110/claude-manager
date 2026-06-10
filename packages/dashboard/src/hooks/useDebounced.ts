/**
 * useDebounced<T> — debounces a value by `ms` milliseconds (default 350).
 *
 * Returns the debounced value. The debounced value only updates after the
 * input value has stopped changing for the specified delay.
 *
 * @example
 * const [query, setQuery] = useState('')
 * const debouncedQuery = useDebounced(query, 350)
 * // debouncedQuery lags query by 350ms
 */
import { useEffect, useRef, useState } from 'react'

export const DEFAULT_DEBOUNCE_MS = 350

export function useDebounced<T>(value: T, ms: number = DEFAULT_DEBOUNCE_MS): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (timerRef.current != null) {
      clearTimeout(timerRef.current)
    }
    timerRef.current = setTimeout(() => {
      setDebouncedValue(value)
    }, ms)

    return () => {
      if (timerRef.current != null) {
        clearTimeout(timerRef.current)
      }
    }
  }, [value, ms])

  return debouncedValue
}
