/**
 * Dashboard — Screen 1 (S01). Sprint 25A: template parity update.
 *
 * Sprint 51 T51-12: welcome/empty state for new users.
 * Sprint 76 T76-FE-1/2: date-range presets [1/7/14/30/90d] via RangeSelector.
 *   - Default 7d. URL ?range=Nd sync.
 *   - KPI cards (Tokens/Cost/Tasks/Errors/Hooks) use selected range.
 *   - Live sessions + Today's activity heatmap: always live / always today (T76-FE-3).
 *
 * Layout:
 * - RangeSelector + QuickActions in header
 * - Computed subtitle: "N sessions live. Y tokens spent in last Nd across Z projects."
 * - 2-column grid: Live sessions (left 2/3) + Today's activity (right 1/3)
 * - Recent sessions table
 */
import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ServerStatusBar } from './dashboard/ServerStatusBar'
import { GlobalStats } from './dashboard/GlobalStats'
import { ActiveSessionsCards } from './dashboard/ActiveSessionsCards'
import { RecentSessionsList } from './dashboard/RecentSessionsList'
import { TodayActivity } from './dashboard/TodayActivity'
import { QuickActions } from './dashboard/QuickActions'
import {
  RangeSelector,
  parseRangeParam,
  rangeToSinceMs,
  rangeLabel,
  type RangeValue,
} from './analytics/RangeSelector'
import { client, type AnalyticsSummary } from '../api/client'
import { qk } from '../lib/queryClient'

function formatNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

// ─── Welcome empty state ──────────────────────────────────────────────────────

function WelcomeEmptyState() {
  return (
    <div
      data-testid="dashboard-empty-state"
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        padding: '32px 24px',
        textAlign: 'center',
        marginBottom: '18px',
      }}
    >
      <div style={{ fontSize: '28px', marginBottom: '12px' }}>👋</div>
      <h2
        style={{
          fontSize: '16px',
          fontWeight: 600,
          margin: '0 0 8px',
          letterSpacing: '-.01em',
        }}
      >
        Welcome to CCM
      </h2>
      <p
        style={{
          fontSize: '13px',
          color: 'var(--ink-2)',
          margin: '0 0 16px',
          lineHeight: 1.5,
        }}
      >
        No sessions recorded yet. Run{' '}
        <code
          style={{
            fontFamily: 'var(--font-mono)',
            background: 'var(--bg-3)',
            padding: '1px 6px',
            borderRadius: 'var(--r-1)',
            fontSize: '12px',
            color: 'var(--ink-1)',
          }}
        >
          claude
        </code>{' '}
        in any project directory to start tracking sessions.
      </p>
      <div
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '12px',
          color: 'var(--ink-3)',
          background: 'var(--bg-3)',
          display: 'inline-block',
          padding: '6px 14px',
          borderRadius: 'var(--r-2)',
          border: '1px solid var(--border)',
        }}
      >
        $ claude
      </div>
    </div>
  )
}

// ─── Dashboard page ───────────────────────────────────────────────────────────

export function Dashboard() {
  const [searchParams, setSearchParams] = useSearchParams()

  // T76A-FE-1..4: Range from URL using centralized parseRangeParam, default 7d
  const range: RangeValue = parseRangeParam(searchParams.get('range'), 7)

  function handleRangeChange(r: RangeValue) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.set('range', String(r))
      return next
    })
  }

  // Subtitle analytics — range-aware sinceMs
  const subtitleSinceMs = useMemo(() => rangeToSinceMs(range), [range])

  const { data: analyticsData, isLoading: analyticsLoading } = useQuery<AnalyticsSummary>({
    queryKey: qk.analytics.filtered({ sinceMs: subtitleSinceMs }),
    queryFn: async () => {
      // T76A-FE-5: bucketBy='auto' for auto-granularity based on span
      const envelope = await client.analytics.get({ sinceMs: subtitleSinceMs, bucketBy: 'auto' })
      return envelope.data
    },
  })

  // Active sessions (deduped with GlobalStats/useDashboardStats — same queryKey)
  const { data: sessionsData, isLoading: sessionsLoading } = useQuery({
    queryKey: qk.sessions.list({ status: 'active' }),
    queryFn: async () => (await client.sessions.list({ status: 'active' })).data,
  })

  // Projects count for subtitle
  const { data: cwdsData } = useQuery({
    queryKey: qk.projects.cwds(),
    queryFn: async () => (await client.projects.cwds()).data.items,
  })

  const isLoading = analyticsLoading || sessionsLoading

  const activeLiveCount = sessionsData?.items.length ?? 0
  const tokensInRange = analyticsData?.totals
    ? formatNum(analyticsData.totals.tokensInput + analyticsData.totals.tokensOutput)
    : '—'
  const projectsCount = cwdsData?.length ?? 0

  // T81-FE-5: separator-style subtitle — more scannable
  const rangeStr = range === 'all' ? 'all time' : `last ${range}d`
  const subtitle =
    analyticsData != null
      ? `${activeLiveCount} conversation${activeLiveCount !== 1 ? 's' : ''} live · ${tokensInRange} tokens · ${projectsCount} project${projectsCount !== 1 ? 's' : ''} · ${rangeStr}`
      : 'Live conversations, recent metrics, and activity.'

  // T51-12: show welcome card when BOTH conditions met AND not still loading
  const sessionItems = sessionsData?.items ?? []
  const analyticsSessionsCount = analyticsData?.totals?.sessions ?? 0
  const showEmptyState = !isLoading && sessionItems.length === 0 && analyticsSessionsCount === 0

  return (
    <div data-testid="screen-dashboard" style={{ padding: '18px 22px 28px', maxWidth: '100%' }}>
      {/* Server offline / degraded banner */}
      <ServerStatusBar data-testid="server-status-bar" />

      {/* Page header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          paddingBottom: '14px',
          marginBottom: '16px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div>
          <div
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              color: 'var(--ink-3)',
              marginBottom: '4px',
            }}
          >
            workspace / <span style={{ color: 'var(--ink-2)' }}>dashboard</span>
          </div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0, letterSpacing: '-.01em' }}>
            Dashboard
          </h1>
          <p style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}>{subtitle}</p>
        </div>
        {/* T76-FE-1: Range selector + existing quick actions */}
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <div data-testid="dashboard-range-selector">
            <RangeSelector currentRange={range} onSelect={handleRangeChange} />
          </div>
          <QuickActions data-testid="quick-actions" />
        </div>
      </div>

      {/* T76-FE-2 / T76A: Global stats strip — passes full RangeValue including 'all' */}
      <GlobalStats data-testid="global-stats" rangeDays={range} />

      {/* T51-12: Welcome empty state (new users with 0 sessions) */}
      {showEmptyState && <WelcomeEmptyState />}

      {/* Main 2-column grid: live sessions (left ~2/3) + today's activity (right ~1/3) */}
      {/* T76-FE-3: TodayActivity stays fixed today-only — no range param passed */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1.4fr 1fr',
          gap: '14px',
          marginBottom: '14px',
        }}
      >
        <ActiveSessionsCards data-testid="active-sessions" />
        <TodayActivity data-testid="today-activity" />
      </div>

      {/* Recent sessions table */}
      <RecentSessionsList data-testid="recent-sessions" />
    </div>
  )
}
