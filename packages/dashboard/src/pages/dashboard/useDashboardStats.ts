/**
 * useDashboardStats — data assembly hook for the Dashboard stat strip (Sprint 51 — T51-16).
 * Sprint 76 T76-FE-2: accepts optional rangeDays to drive sinceMs for KPI range filter.
 *
 * Consolidates:
 *   - analytics query — deduped when rangeDays=0 (today-only); separate key when range set
 *   - sessions query (qk.sessions.list({status:'active'})) — always live, unaffected by range
 *
 * Returns computed values ready to render. Applies ?? 0 defaults so callers
 * never crash on old server shape (backwards compat — T51-3 defensive case).
 */
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { client, CcmOfflineError, CcmAuthError, type AnalyticsSummary } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { formatCurrency } from '../../lib/format'
import type { RangeValue } from '../analytics/RangeSelector'

export interface DashboardStats {
  // Counts
  activeSessions: number
  totalSessionsToday: number
  tokensToday: number
  // Cost
  costToday: number
  costTodayStr: string
  costPriorPeriod: number
  costDelta: number | null
  costDeltaStr: string | null
  costDeltaDir: 'up' | 'down' | 'neutral' | null
  // Errors + tasks
  errorsToday: number
  tasksCompletedToday: number
  // Hooks fired today (Sprint 69 T69-4 — real tool_calls in window, not installs)
  hooksFiredToday: number
  // Tool distribution
  toolDistribution: Array<{ toolName: string; count: number }>
  // Query state
  isLoading: boolean
  isError: boolean
  isOffline: boolean
  isAuthError: boolean
  // Raw analytics (for consumers that need the full shape)
  analytics: AnalyticsSummary | undefined
}

/**
 * Sprint 76 T76-FE-2: rangeDays=0 → today-only (compat). >0 → Nd window.
 * Sprint 76A: accepts RangeValue — 'all' → sinceMs=1 (all-time KPIs).
 */
export function useDashboardStats(range: number | RangeValue = 0): DashboardStats {
  // Stable today-start — prevents query storm (Sprint 24 lesson)
  const [todayStartMs] = useState(() => new Date().setHours(0, 0, 0, 0))
  const [nowMs] = useState(() => Date.now())

  // sinceMs: 'all' = 1 (epoch+1), 0 = today-start (compat), >0 = Nd window from now
  const sinceMs = useMemo(() => {
    if (range === 'all') return 1
    if (range === 0) return todayStartMs
    return nowMs - (range as number) * 24 * 3600 * 1000
  }, [range, nowMs, todayStartMs])

  const isAllTime = range === 'all'
  const isRanged = range !== 0

  const {
    data: analytics,
    isLoading: analyticsLoading,
    isError: analyticsError,
    error: analyticsErr,
  } = useQuery<AnalyticsSummary>({
    // 'all' + ranged → filtered key (separate cache); today-only → global() (dedup)
    queryKey: isRanged ? qk.analytics.filtered({ sinceMs, range }) : qk.analytics.global(),
    queryFn: async () => {
      // T76A-FE-5: bucketBy='auto' — BE picks hour/day/week/month based on span
      const envelope = await client.analytics.get({ sinceMs, bucketBy: 'auto' })
      return envelope.data
    },
  })

  // Active sessions — deduped with Dashboard.tsx (same key)
  const { data: sessionsData, isLoading: sessionsLoading } = useQuery({
    queryKey: qk.sessions.list({ status: 'active' }),
    queryFn: async () => (await client.sessions.list({ status: 'active' })).data,
  })

  const isLoading = analyticsLoading || sessionsLoading
  const isError = analyticsError
  const isOffline = analyticsErr instanceof CcmOfflineError
  const isAuthError = analyticsErr instanceof CcmAuthError

  // ── Derived values ──────────────────────────────────────────────────────────

  const totals = analytics?.totals
  const activeSessions = sessionsData?.items?.length ?? 0
  const totalSessionsToday = totals?.sessions ?? 0
  const tokensToday = totals != null ? totals.tokensInput + totals.tokensOutput : 0

  const costToday = totals?.costEstimate ?? 0
  const costTodayStr = totals != null ? formatCurrency(costToday) : '—'

  // New Sprint 51 fields — ?? 0 for backwards compat with old server shape
  const errorsToday = totals?.errorsToday ?? 0
  const tasksCompletedToday = totals?.tasksCompletedToday ?? 0
  const costPriorPeriod = totals?.costPriorPeriod ?? 0
  // Sprint 69 T69-4 — hooksFiredToday now real (tool_calls fired in window, not installs)
  const hooksFiredToday = totals?.hooksFiredToday ?? 0

  // Cost delta: only meaningful when prior period > 0
  let costDelta: number | null = null
  let costDeltaStr: string | null = null
  let costDeltaDir: 'up' | 'down' | 'neutral' | null = null

  if (totals != null && costPriorPeriod > 0) {
    costDelta = costToday - costPriorPeriod
    const absDelta = Math.abs(costDelta)
    const sign = costDelta >= 0 ? '+' : '-'
    costDeltaStr = `${sign}${formatCurrency(absDelta)} vs yesterday`

    // Red if cost up >20%, green if cost down, neutral otherwise
    const pctChange = (costDelta / costPriorPeriod) * 100
    if (pctChange > 20) {
      costDeltaDir = 'down' // deltaDir 'down' = red (error color per design)
    } else if (costDelta < 0) {
      costDeltaDir = 'up' // deltaDir 'up' = green (ok color)
    } else {
      costDeltaDir = 'neutral'
    }
  }

  const toolDistribution = analytics?.toolDistribution ?? []

  return {
    activeSessions,
    totalSessionsToday,
    tokensToday,
    costToday,
    costTodayStr,
    costPriorPeriod,
    costDelta,
    costDeltaStr,
    costDeltaDir,
    errorsToday,
    tasksCompletedToday,
    hooksFiredToday,
    toolDistribution,
    isLoading,
    isError,
    isOffline,
    isAuthError,
    analytics,
  }
}
