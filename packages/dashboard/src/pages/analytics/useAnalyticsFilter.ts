/**
 * useAnalyticsFilter — range + project URL sync (Sprint 67 T67-2 + T67-5/6).
 * URL: ?range=14 ?project=<path>
 * Default range: 14d.
 */
import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

export interface AnalyticsFilter {
  rangedays: number
  sinceMs: number
  untilMs: number
  projectPath?: string
}

function daysToMs(days: number): number {
  return days * 24 * 3600 * 1000
}

export function useAnalyticsFilter() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [nowMs] = useState(() => Date.now())

  const rangeDays = parseInt(searchParams.get('range') ?? '14', 10) || 14
  const projectPath = searchParams.get('project') ?? undefined

  const sinceMs = nowMs - daysToMs(rangeDays)
  const untilMs = nowMs

  const setRange = useCallback(
    (days: number) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.set('range', String(days))
        return next
      })
    },
    [setSearchParams],
  )

  const setProject = useCallback(
    (path: string | undefined) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        if (path) next.set('project', path)
        else next.delete('project')
        return next
      })
    },
    [setSearchParams],
  )

  return {
    rangeDays,
    sinceMs,
    untilMs,
    projectPath,
    setRange,
    setProject,
  }
}
