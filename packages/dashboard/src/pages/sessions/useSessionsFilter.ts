/**
 * useSessionsFilter — URL-synced filter state for Sessions list (Sprint 52A T52A-4).
 *
 * Manages: status, search (debounced), errorsOnly, sinceMs, untilMs, sortBy, sortDir, page.
 * All state is URL-synced via useSearchParams for bookmarkability + back-button.
 *
 * Sort cycle: null → 'asc' → 'desc' → null (asc-first per pre-scaffold test acceptance).
 *
 * URL canonical forms:
 *   ?status=active|ended    (all = no param)
 *   ?search=<text>          (debounced 300ms)
 *   ?errors=true            (canonical; also reads ?errorsOnly=true for compat)
 *   ?sinceMs=<epoch>        (ISO date converted to epoch ms)
 *   ?untilMs=<epoch>
 *   ?sortBy=startedAt|costEstimate|duration|errorCount
 *   ?sortDir=asc|desc
 *   ?page=<n>               (0-based, absent = 0)
 */
import { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

export type SortableColumn = 'startedAt' | 'costEstimate' | 'duration' | 'errorCount'
export type SortDir = 'asc' | 'desc'
export type StatusFilter = 'all' | 'active' | 'ended'
// T80-FE-2: Source/entrypoint filter chips (CEO: All/CLI/SDK, default CLI)
export type SourceFilter = 'all' | 'cli' | 'sdk'
/** Entrypoint values that count as "SDK" */
export const SDK_ENTRYPOINTS = new Set(['sdk-py', 'sdk-ts', 'sdk-cli'])
/** Entrypoint values that count as "CLI" */
export const CLI_ENTRYPOINTS = new Set(['cli'])

export interface SessionsFilterState {
  status: StatusFilter
  source: SourceFilter
  search: string
  errorsOnly: boolean
  showEmpty: boolean
  sinceMs: number | null
  untilMs: number | null
  sortBy: SortableColumn | null
  sortDir: SortDir | null
  page: number
}

export interface SessionsFilterActions {
  setStatus: (s: StatusFilter) => void
  setSource: (s: SourceFilter) => void
  setSearch: (q: string) => void
  toggleErrorsOnly: () => void
  toggleShowEmpty: () => void
  setDateRange: (sinceMs: number | null, untilMs: number | null) => void
  clearDateRange: () => void
  cycleSort: (col: SortableColumn) => void
  setPage: (p: number) => void
  clearAllFilters: () => void
  /** Search input value (pre-debounce) — bind to <input> value */
  searchInputValue: string
  setSearchInputValue: (v: string) => void
  /** Assembled query params for the API call */
  queryParams: Record<string, string | number | boolean>
  /** Whether any non-default filters are active */
  hasActiveFilters: boolean
}

export type UseSessionsFilterReturn = SessionsFilterState & SessionsFilterActions

const PAGE_SIZE = 50

export function useSessionsFilter(): UseSessionsFilterReturn {
  const [searchParams, setSearchParams] = useSearchParams()

  // ── Read state from URL ─────────────────────────────────────────────────────

  const status = (searchParams.get('status') as StatusFilter) ?? 'all'
  const page = Math.max(0, parseInt(searchParams.get('page') ?? '0', 10) || 0)

  // T80-FE-2: source filter — default 'cli' (CEO: show CLI conversations first)
  const rawSource = searchParams.get('source')
  const source: SourceFilter = rawSource === 'all' || rawSource === 'sdk' ? rawSource : 'cli'

  // T80-FE-6: show empty sessions toggle
  const showEmpty = searchParams.get('showEmpty') === 'true'

  // errorsOnly: canonical ?errors=true, also accepts ?errorsOnly=true
  const errorsOnly =
    searchParams.get('errors') === 'true' || searchParams.get('errorsOnly') === 'true'

  const sinceMs = searchParams.has('sinceMs')
    ? parseInt(searchParams.get('sinceMs')!, 10) || null
    : null
  const untilMs = searchParams.has('untilMs')
    ? parseInt(searchParams.get('untilMs')!, 10) || null
    : null

  const sortBy = (searchParams.get('sortBy') as SortableColumn) ?? null
  const sortDir = (searchParams.get('sortDir') as SortDir) ?? null

  // URL-synced search (the committed value after debounce)
  const searchCommitted = searchParams.get('search') ?? ''

  // ── Local input value (pre-debounce) ───────────────────────────────────────

  const [searchInputValue, setSearchInputValue] = useState(searchCommitted)

  // Sync input if URL changes externally (e.g. back button)
  useEffect(() => {
    setSearchInputValue(searchCommitted)
  }, [searchCommitted])

  // Debounce: commit to URL 300ms after last keystroke
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (searchInputValue) {
            next.set('search', searchInputValue)
          } else {
            next.delete('search')
          }
          next.delete('page') // reset pagination on search change
          return next
        },
        { replace: true },
      )
    }, 300)
    return () => clearTimeout(timer)
  }, [searchInputValue, setSearchParams])

  // ── Actions ─────────────────────────────────────────────────────────────────

  const setStatus = useCallback(
    (s: StatusFilter) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        if (s === 'all') next.delete('status')
        else next.set('status', s)
        next.delete('page')
        return next
      })
    },
    [setSearchParams],
  )

  const toggleErrorsOnly = useCallback(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      // Always remove both forms; write canonical ?errors=true
      next.delete('errorsOnly')
      if (next.get('errors') === 'true') {
        next.delete('errors')
      } else {
        next.set('errors', 'true')
      }
      next.delete('page')
      return next
    })
  }, [setSearchParams])

  const setDateRange = useCallback(
    (since: number | null, until: number | null) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        if (since != null) next.set('sinceMs', String(since))
        else next.delete('sinceMs')
        if (until != null) next.set('untilMs', String(until))
        else next.delete('untilMs')
        next.delete('page')
        return next
      })
    },
    [setSearchParams],
  )

  const clearDateRange = useCallback(() => {
    setDateRange(null, null)
  }, [setDateRange])

  // Sort cycle: null → asc → desc → null
  const cycleSort = useCallback(
    (col: SortableColumn) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        const currentCol = prev.get('sortBy') as SortableColumn | null
        const currentDir = prev.get('sortDir') as SortDir | null

        if (currentCol !== col) {
          // New column: start at asc
          next.set('sortBy', col)
          next.set('sortDir', 'asc')
        } else if (currentDir === 'asc') {
          next.set('sortBy', col)
          next.set('sortDir', 'desc')
        } else {
          // was desc → clear sort
          next.delete('sortBy')
          next.delete('sortDir')
        }
        next.delete('page')
        return next
      })
    },
    [setSearchParams],
  )

  const setPage = useCallback(
    (p: number) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        if (p <= 0) next.delete('page')
        else next.set('page', String(p))
        return next
      })
    },
    [setSearchParams],
  )

  const setSource = useCallback(
    (s: SourceFilter) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        // 'cli' is default — omit from URL to keep it clean
        if (s === 'cli') next.delete('source')
        else next.set('source', s)
        next.delete('page')
        return next
      })
    },
    [setSearchParams],
  )

  const toggleShowEmpty = useCallback(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      if (next.get('showEmpty') === 'true') next.delete('showEmpty')
      else next.set('showEmpty', 'true')
      return next
    })
  }, [setSearchParams])

  const clearAllFilters = useCallback(() => {
    setSearchInputValue('')
    setSearchParams(new URLSearchParams())
  }, [setSearchParams])

  // ── Assembled query params (for React Query key + API call) ─────────────────

  const queryParams: Record<string, string | number | boolean> = {
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  }
  if (status === 'active') queryParams['status'] = 'active'
  if (status === 'ended') queryParams['status'] = 'ended'
  if (searchCommitted) queryParams['search'] = searchCommitted
  if (errorsOnly) queryParams['errorsOnly'] = true
  if (sinceMs != null) queryParams['sinceMs'] = sinceMs
  if (untilMs != null) queryParams['untilMs'] = untilMs
  if (sortBy != null) queryParams['sortBy'] = sortBy
  if (sortDir != null) queryParams['sortDir'] = sortDir

  const hasActiveFilters =
    status !== 'all' ||
    source !== 'cli' || // cli is default, non-default = active filter
    errorsOnly ||
    showEmpty ||
    !!searchCommitted ||
    sinceMs != null ||
    untilMs != null ||
    sortBy != null

  return {
    // State
    status,
    source,
    showEmpty,
    search: searchCommitted,
    errorsOnly,
    sinceMs,
    untilMs,
    sortBy,
    sortDir,
    page,
    // Actions
    setStatus,
    setSource,
    setSearch: setSearchInputValue,
    toggleErrorsOnly,
    toggleShowEmpty,
    setDateRange,
    clearDateRange,
    cycleSort,
    setPage,
    clearAllFilters,
    searchInputValue,
    setSearchInputValue,
    queryParams,
    hasActiveFilters,
  }
}
