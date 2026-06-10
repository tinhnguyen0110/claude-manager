/**
 * useAgentSearch — search state + 300ms debounce + URL ?q= sync (Sprint 57 T57-4).
 */
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { AgentFile } from '../../api/client'

export interface UseAgentSearchReturn {
  searchInputValue: string
  setSearchInputValue: (v: string) => void
  debouncedQ: string
  hasActiveFilter: boolean
  filterAgents: (agents: AgentFile[]) => AgentFile[]
}

export function useAgentSearch(): UseAgentSearchReturn {
  const [searchParams, setSearchParams] = useSearchParams()
  const qFromUrl = searchParams.get('q') ?? ''
  const [searchInputValue, setSearchInputValue] = useState(qFromUrl)
  const [debouncedQ, setDebouncedQ] = useState(qFromUrl)

  // Sync input when URL changes externally
  useEffect(() => {
    setSearchInputValue(qFromUrl)
  }, [qFromUrl])

  // Debounce: commit to URL 300ms after last keystroke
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

  function filterAgents(agents: AgentFile[]): AgentFile[] {
    if (!debouncedQ.trim()) return agents
    const q = debouncedQ.toLowerCase()
    return agents.filter(
      (a) => a.name.toLowerCase().includes(q) || (a.description ?? '').toLowerCase().includes(q),
    )
  }

  return {
    searchInputValue,
    setSearchInputValue,
    debouncedQ,
    hasActiveFilter: !!debouncedQ.trim(),
    filterAgents,
  }
}
