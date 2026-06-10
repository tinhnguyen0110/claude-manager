/**
 * useSkillSearch — search state + 300ms debounce + URL ?q= sync (Sprint 58 T58-4).
 * Mirror of useAgentSearch from Sprint 57.
 */
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { SkillFile } from '../../api/client'

export interface UseSkillSearchReturn {
  searchInputValue: string
  setSearchInputValue: (v: string) => void
  debouncedQ: string
  hasActiveFilter: boolean
  filterSkills: (skills: SkillFile[]) => SkillFile[]
}

export function useSkillSearch(): UseSkillSearchReturn {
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

  function filterSkills(skills: SkillFile[]): SkillFile[] {
    if (!debouncedQ.trim()) return skills
    const q = debouncedQ.toLowerCase()
    return skills.filter(
      (s) => s.name.toLowerCase().includes(q) || (s.description ?? '').toLowerCase().includes(q),
    )
  }

  return {
    searchInputValue,
    setSearchInputValue,
    debouncedQ,
    hasActiveFilter: !!debouncedQ.trim(),
    filterSkills,
  }
}
