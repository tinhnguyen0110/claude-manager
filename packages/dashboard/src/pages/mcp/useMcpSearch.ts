/**
 * useMcpSearch — search + 300ms debounce + URL ?q= sync (Sprint 59 T59-4).
 */
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { McpServerEntry } from '../../api/client'

export interface UseMcpSearchReturn {
  searchInputValue: string
  setSearchInputValue: (v: string) => void
  debouncedQ: string
  hasActiveFilter: boolean
  filterServers: (servers: McpServerEntry[]) => McpServerEntry[]
}

export function useMcpSearch(): UseMcpSearchReturn {
  const [searchParams, setSearchParams] = useSearchParams()
  const qFromUrl = searchParams.get('q') ?? ''
  const [searchInputValue, setSearchInputValue] = useState(qFromUrl)
  const [debouncedQ, setDebouncedQ] = useState(qFromUrl)

  useEffect(() => {
    setSearchInputValue(qFromUrl)
  }, [qFromUrl])

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(searchInputValue)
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

  function filterServers(servers: McpServerEntry[]): McpServerEntry[] {
    if (!debouncedQ.trim()) return servers
    const q = debouncedQ.toLowerCase()
    return servers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.command ?? '').toLowerCase().includes(q) ||
        (s.url ?? '').toLowerCase().includes(q),
    )
  }

  return {
    searchInputValue,
    setSearchInputValue,
    debouncedQ,
    hasActiveFilter: !!debouncedQ.trim(),
    filterServers,
  }
}
