/**
 * useShellStatus — live status info for the Shell footer + sidebar badges.
 *
 * Sprint 8 / T_42 F2: replaces hardcoded template constants (`:7421`,
 * `3 active sessions`, `148.2k tokens today`) with React Query-backed data.
 *
 * The hook is cheap because:
 *   - All queries are cached by qk.* (shared with screens that already mount them)
 *   - staleTime defaults from queryClient (5s) prevent thrash
 *   - On the dashboard route, every query is already in-flight from screens,
 *     so this is a free re-read of cache
 */
import { useQuery } from '@tanstack/react-query'
import { client, CcmOfflineError } from '../api/client'
import { qk } from './queryClient'

export interface ShellStatus {
  /** Server port from /api/config; null when offline. */
  port: number | null
  /** Active session count; 0 when offline or no data. */
  activeSessions: number
  /** Tokens today (input + output) from /api/analytics; 0 when offline. */
  tokensToday: number
  /** Server version from /health; null when offline. */
  version: string | null
  /** True if any of the above queries are loading on first mount. */
  isLoading: boolean
  /** True if server is unreachable. */
  isOffline: boolean
}

export function useShellStatus(): ShellStatus {
  const config = useQuery({
    queryKey: qk.config(),
    queryFn: async () => (await client.config.get()).data,
  })

  const activeSessionsQuery = useQuery({
    queryKey: qk.sessions.list({ status: 'active' }),
    queryFn: async () => (await client.sessions.list({ status: 'active', limit: 100 })).data,
  })

  const analyticsQuery = useQuery({
    queryKey: qk.analytics.global(),
    queryFn: async () => (await client.analytics.get()).data,
  })

  const healthQuery = useQuery({
    queryKey: qk.health(),
    queryFn: async () => (await client.health()).data,
  })

  const isOffline =
    config.error instanceof CcmOfflineError ||
    activeSessionsQuery.error instanceof CcmOfflineError ||
    healthQuery.error instanceof CcmOfflineError

  const isLoading =
    !isOffline &&
    (config.isLoading ||
      activeSessionsQuery.isLoading ||
      analyticsQuery.isLoading ||
      healthQuery.isLoading)

  const totals = analyticsQuery.data?.totals
  const tokensToday = (totals?.tokensInput ?? 0) + (totals?.tokensOutput ?? 0)

  return {
    port: config.data?.port ?? null,
    activeSessions: activeSessionsQuery.data?.total ?? 0,
    tokensToday,
    version: healthQuery.data?.version ?? null,
    isLoading,
    isOffline,
  }
}
