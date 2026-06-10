/**
 * GlobalStats — stat strip showing today's aggregated metrics (Sprint 51 refactor).
 *
 * Sprint 51 changes:
 *   - StatTile extracted to packages/dashboard/src/components/StatTile.tsx (T51-15)
 *   - Data fetching extracted to useDashboardStats hook (T51-16)
 *   - Card 5 "Avg deviation" → "Errors today" (T51-6)
 *   - Tasks completed uses real tasksCompletedToday from analytics (T51-7)
 *   - Cost card shows +/- delta vs yesterday (T51-8)
 *   - All cards are clickable → navigate to filtered views (T51-10)
 *   - Loading: shimmer skeleton via StatTile loading prop (T51-11)
 *   - "Quick insights" section: Top 3 tools today (T51-9)
 *
 * Cards (Sprint 51):
 *   1. Live sessions  — active count → /sessions?status=active
 *   2. Tokens today   — total in+out → /analytics
 *   3. Est. cost      — today + Δ vs yesterday → /analytics
 *   4. Tasks completed — tasksCompletedToday → /tasks
 *   5. Errors today   — errorsToday, red when > 0 → /sessions?errors=true
 */
import { useNavigate } from 'react-router-dom'
import { StatTile } from '../../components/StatTile'
import { useDashboardStats } from './useDashboardStats'
import { rangeLabel, type RangeValue } from '../analytics/RangeSelector'

// ─── Streaming pill ───────────────────────────────────────────────────────────

function StreamingPill() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginTop: '1px' }}>
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          padding: '1px 6px',
          borderRadius: '999px',
          fontSize: '10.5px',
          fontFamily: 'var(--font-mono)',
          background: 'var(--ok-soft)',
          border: '1px solid #2a4a2c',
          color: 'var(--ok)',
        }}
      >
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: 'var(--ok)',
            display: 'inline-block',
          }}
        />
        streaming
      </span>
    </div>
  )
}

// ─── Quick insights — Top 3 tools ─────────────────────────────────────────────

function QuickInsights({
  toolDistribution,
  loading,
  label,
}: {
  toolDistribution: Array<{ toolName: string; count: number }>
  loading: boolean
  label: string
}) {
  const top3 = toolDistribution.slice(0, 3)

  return (
    <div
      data-testid="quick-insights-tools"
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        padding: '10px 14px',
        marginBottom: '18px',
      }}
    >
      <div
        style={{
          fontSize: '10.5px',
          textTransform: 'uppercase',
          letterSpacing: '.08em',
          color: 'var(--ink-3)',
          fontWeight: 500,
          marginBottom: '8px',
        }}
      >
        Top tools {label}
      </div>

      {loading ? (
        <div style={{ display: 'flex', gap: '10px' }}>
          {[80, 60, 70].map((w, i) => (
            <span
              key={i}
              className="skeleton"
              style={{ display: 'block', width: w, height: 20, borderRadius: 'var(--r-1)' }}
            />
          ))}
        </div>
      ) : top3.length === 0 ? (
        <span style={{ fontSize: '12px', color: 'var(--ink-3)' }}>No tool calls yet {label}</span>
      ) : (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {top3.map(({ toolName, count }, idx) => (
            <span
              key={toolName}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '2px 8px',
                borderRadius: '999px',
                fontSize: '11px',
                fontFamily: 'var(--font-mono)',
                background: idx === 0 ? 'var(--bg-3)' : 'var(--bg-2)',
                border: '1px solid var(--border)',
                color: idx === 0 ? 'var(--ink-1)' : 'var(--ink-2)',
              }}
            >
              <span style={{ fontWeight: 600 }}>#{idx + 1}</span>
              {toolName}
              <span style={{ color: 'var(--ink-3)', fontSize: '10px' }}>{count}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export interface GlobalStatsProps {
  'data-testid'?: string
  /** Sprint 76 T76-FE-2: range for KPI window. 0 = today-only (default). Sprint 76A: accepts 'all'. */
  rangeDays?: number | RangeValue
}

export function GlobalStats({ 'data-testid': testId, rangeDays = 0 }: GlobalStatsProps) {
  const navigate = useNavigate()
  const {
    activeSessions,
    totalSessionsToday,
    tokensToday,
    costTodayStr,
    costToday,
    costDeltaStr,
    costDeltaDir,
    errorsToday,
    tasksCompletedToday,
    hooksFiredToday,
    toolDistribution,
    isLoading,
    isOffline,
    isAuthError,
  } = useDashboardStats(rangeDays)

  // T76A: Dynamic label suffix — 'all' → "(all)", 7 → "(7d)", 0 → "today"
  const label = rangeDays === 0 ? 'today' : rangeLabel(rangeDays as RangeValue)

  if (isAuthError) {
    return (
      <div
        data-testid={testId}
        style={{
          padding: '12px',
          color: 'var(--warn)',
          fontSize: '12px',
          fontFamily: 'var(--font-mono)',
        }}
      >
        Run `ccm init` to get started
      </div>
    )
  }

  const makeTestId = (suffix: string) => (testId != null ? `${testId}-${suffix}` : `stat-${suffix}`)

  return (
    <div data-testid={testId}>
      {/* ── Stat strip: 6 cards (5 original + Hooks fired — Sprint 69 T69-4) ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(6, 1fr)',
          gap: '10px',
          marginBottom: '10px',
        }}
      >
        {/* 1. Live sessions → /sessions?status=active */}
        <StatTile
          label="Live sessions"
          value={String(activeSessions)}
          {...(!isLoading ? { numericValue: activeSessions } : {})}
          {...(!isLoading && totalSessionsToday > 0
            ? { unit: `of ${totalSessionsToday} today` }
            : {})}
          loading={isLoading}
          {...(isOffline ? { delta: 'offline', deltaDir: 'warn' as const } : {})}
          testId={makeTestId('sessions')}
          onClick={() => void navigate('/sessions?status=active')}
          ariaLabel="Live sessions — go to active sessions"
        >
          {!isLoading && !isOffline && <StreamingPill />}
        </StatTile>

        {/* 2. Tokens (range-aware) → /analytics */}
        <StatTile
          label={`Tokens ${label}`}
          value={String(tokensToday)}
          {...(!isLoading ? { numericValue: tokensToday } : {})}
          loading={isLoading}
          testId={makeTestId('tokens')}
          onClick={() => void navigate('/analytics')}
          ariaLabel={`Tokens ${label} — go to analytics`}
        />

        {/* 3. Estimated cost (range-aware) + delta → /analytics */}
        <StatTile
          label={`Est. cost ${label}`}
          value={costTodayStr}
          loading={isLoading}
          {...(costDeltaStr != null
            ? { delta: costDeltaStr, deltaDir: costDeltaDir ?? ('neutral' as const) }
            : !isLoading && costToday === 0
              ? { delta: 'no spend', deltaDir: 'neutral' as const }
              : {})}
          testId={makeTestId('cost')}
          onClick={() => void navigate('/analytics')}
          ariaLabel={`Estimated cost ${label} — go to analytics`}
        />

        {/* 4. Tasks completed (range-aware) → /tasks */}
        <StatTile
          label={`Tasks ${label}`}
          value={String(tasksCompletedToday)}
          {...(!isLoading ? { numericValue: tasksCompletedToday } : {})}
          loading={isLoading}
          testId={makeTestId('tasks')}
          onClick={() => void navigate('/tasks')}
          ariaLabel={`Tasks completed ${label} — go to tasks`}
        />

        {/* 5. Errors (range-aware) → /sessions?errors=true */}
        <StatTile
          label={`Errors ${label}`}
          value={String(errorsToday)}
          {...(!isLoading ? { numericValue: errorsToday } : {})}
          loading={isLoading}
          {...(!isLoading && errorsToday > 0
            ? { delta: 'view errors', deltaDir: 'down' as const }
            : !isLoading
              ? { delta: 'no errors', deltaDir: 'neutral' as const }
              : {})}
          testId={makeTestId('errors')}
          onClick={() => void navigate('/sessions?errors=true')}
          ariaLabel={`Errors ${label} — go to sessions with errors`}
        />

        {/* 6. Hooks fired today — Sprint 69 T69-4 re-enabled (real tool_calls count) */}
        <StatTile
          label={`Hooks ${label}`}
          value={isLoading ? '—' : String(hooksFiredToday)}
          {...(!isLoading ? { numericValue: hooksFiredToday } : {})}
          loading={isLoading}
          {...(!isLoading && hooksFiredToday > 0
            ? { delta: 'hooks active', deltaDir: 'up' as const }
            : !isLoading
              ? { delta: 'no hooks fired', deltaDir: 'neutral' as const }
              : {})}
          testId={makeTestId('hooks-fired')}
          onClick={() => void navigate('/hooks')}
          ariaLabel={`Hooks fired ${label} — go to hooks`}
        />
      </div>

      {/* ── Quick insights: Top 3 tools today ───────────────────────────────── */}
      <QuickInsights toolDistribution={toolDistribution} loading={isLoading} label={label} />
    </div>
  )
}
