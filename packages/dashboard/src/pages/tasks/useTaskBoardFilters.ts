/**
 * useTaskBoardFilters — URL-synced filter state for TaskBoard (Sprint 54 T54-2).
 * Mirrors useSessionsFilter from Sprint 52A.
 *
 * URL params: cwd, status (multi-value), from, to, q (search, debounced 300ms)
 */
import { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

export const ALL_STATUSES = ['pending', 'in_progress', 'blocked', 'done'] as const
export type TaskStatus = (typeof ALL_STATUSES)[number]

export interface TaskBoardFilterState {
  cwdParam: string
  statusParams: string[]
  fromParam: string
  toParam: string
  searchParam: string
  /** Input value (pre-debounce) */
  searchInputValue: string
  setSearchInputValue: (v: string) => void
  /** Whether any non-cwd filter is active */
  hasActiveFilters: boolean
}

export interface TaskBoardFilterActions {
  setCwd: (cwd: string) => void
  toggleStatus: (s: string) => void
  setDateParam: (key: 'from' | 'to', val: string) => void
  clearFilters: () => void
}

export type UseTaskBoardFiltersReturn = TaskBoardFilterState & TaskBoardFilterActions

export function useTaskBoardFilters(): UseTaskBoardFiltersReturn {
  const [searchParams, setSearchParams] = useSearchParams()

  const cwdParam = searchParams.get('cwd') ?? ''
  const statusParams = searchParams.getAll('status')
  const fromParam = searchParams.get('from') ?? ''
  const toParam = searchParams.get('to') ?? ''
  const searchCommitted = searchParams.get('q') ?? ''

  const [searchInputValue, setSearchInputValue] = useState(searchCommitted)

  // Sync input when URL changes externally (back button)
  useEffect(() => {
    setSearchInputValue(searchCommitted)
  }, [searchCommitted])

  // Debounce search → URL
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (searchInputValue.trim()) next.set('q', searchInputValue.trim())
          else next.delete('q')
          return next
        },
        { replace: true },
      )
    }, 300)
    return () => clearTimeout(timer)
  }, [searchInputValue, setSearchParams])

  const setCwd = useCallback(
    (cwd: string) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.set('cwd', cwd)
        return next
      })
    },
    [setSearchParams],
  )

  const toggleStatus = useCallback(
    (s: string) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        const explicit = next.getAll('status')
        const effective = explicit.length === 0 ? [...ALL_STATUSES] : explicit
        next.delete('status')
        if (effective.includes(s)) {
          const remaining = effective.filter((x) => x !== s)
          if (remaining.length < ALL_STATUSES.length) {
            remaining.forEach((x) => next.append('status', x))
          }
        } else {
          ;[...effective, s].forEach((x) => next.append('status', x))
        }
        return next
      })
    },
    [setSearchParams],
  )

  const setDateParam = useCallback(
    (key: 'from' | 'to', val: string) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        if (val) next.set(key, val)
        else next.delete(key)
        return next
      })
    },
    [setSearchParams],
  )

  const clearFilters = useCallback(() => {
    setSearchInputValue('')
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('status')
      next.delete('from')
      next.delete('to')
      next.delete('q')
      // Keep cwd — it's the required selector
      return next
    })
  }, [setSearchParams])

  const hasActiveFilters = statusParams.length > 0 || !!fromParam || !!toParam || !!searchCommitted

  return {
    cwdParam,
    statusParams,
    fromParam,
    toParam,
    searchParam: searchCommitted,
    searchInputValue,
    setSearchInputValue,
    hasActiveFilters,
    setCwd,
    toggleStatus,
    setDateParam,
    clearFilters,
  }
}
