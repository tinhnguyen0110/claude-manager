/**
 * useProvidersList — search + sort + URL sync (Sprint 66 T66-2 + T66-5/6).
 * Debounced 300ms search. URL ?q= ?sort= sync.
 */
import { useCallback, useDeferredValue, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ProviderProfile } from '../../api/client'
import { sortProfiles, type SortField } from './provider-format'

export function useProvidersList(profiles: ProviderProfile[]) {
  const [searchParams, setSearchParams] = useSearchParams()

  const [searchInputValue, setSearchInputValue] = useState(() => searchParams.get('q') ?? '')
  const debouncedQ = useDeferredValue(searchInputValue)

  const sort = (searchParams.get('sort') ?? 'active') as SortField

  const setSort = useCallback(
    (s: SortField) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.set('sort', s)
        return next
      })
    },
    [setSearchParams],
  )

  const filtered = useMemo(() => {
    const q = debouncedQ.toLowerCase().trim()
    const matching = q
      ? profiles.filter(
          (p) => p.name.toLowerCase().includes(q) || p.providerType.toLowerCase().includes(q),
        )
      : profiles
    return sortProfiles(matching, sort)
  }, [profiles, debouncedQ, sort])

  return {
    searchInputValue,
    setSearchInputValue,
    debouncedQ,
    sort,
    setSort,
    filtered,
    hasFilter: debouncedQ.length > 0,
  }
}
