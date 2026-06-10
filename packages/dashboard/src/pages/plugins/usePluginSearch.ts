/**
 * usePluginSearch — search + type filter + sort for plugins (Sprint 63 T63-2).
 * Debounced 300ms. URL ?q= ?type= sync.
 */
import { useCallback, useDeferredValue, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { PluginEntry } from '../../api/client'
import { getPluginTypeLabel } from './plugin-format'

export type PluginTypeFilter = 'all' | 'LSP' | 'Agent' | 'Skills' | 'Hooks' | 'MCP' | 'Plugin'

export const PLUGIN_TYPE_OPTIONS: PluginTypeFilter[] = [
  'all',
  'LSP',
  'Agent',
  'Skills',
  'Hooks',
  'MCP',
  'Plugin',
]

export function usePluginSearch(plugins: PluginEntry[]) {
  const [searchParams, setSearchParams] = useSearchParams()

  const [searchInputValue, setSearchInputValue] = useState(() => searchParams.get('q') ?? '')
  const debouncedQ = useDeferredValue(searchInputValue)

  const typeFilter = (searchParams.get('type') ?? 'all') as PluginTypeFilter

  const setTypeFilter = useCallback(
    (t: PluginTypeFilter) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        if (t === 'all') next.delete('type')
        else next.set('type', t)
        return next
      })
    },
    [setSearchParams],
  )

  const filteredPlugins = useMemo(() => {
    const q = debouncedQ.toLowerCase().trim()
    return plugins.filter((p) => {
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.key.toLowerCase().includes(q) ||
        p.marketplace.toLowerCase().includes(q)
      const matchType = typeFilter === 'all' || getPluginTypeLabel(p.name) === typeFilter
      return matchQ && matchType
    })
  }, [plugins, debouncedQ, typeFilter])

  const hasActiveFilter = debouncedQ.length > 0 || typeFilter !== 'all'

  return {
    searchInputValue,
    setSearchInputValue,
    debouncedQ,
    typeFilter,
    setTypeFilter,
    filteredPlugins,
    hasActiveFilter,
  }
}
