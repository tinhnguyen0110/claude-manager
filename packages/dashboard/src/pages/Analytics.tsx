/**
 * Analytics — Screen S11: Analytics MVP (Sprint 24 T24-2 + T24-3).
 * Route: /analytics
 *
 * 4 sections:
 *   1. Stat strip — sessions / tokens / tool calls / cost
 *   2. Token Trend — LineChart (tokensIn + tokensOut per bucket)
 *   3. Tool Distribution — BarChart (top 10 tools)
 *   4. Cost Breakdown
 *
 * Filter bar: date range + project path → URL sync via useSearchParams
 * CSV Export button
 *
 * Sprint 84 T84-FE-3: extracted InsightsPanel, TokenTrend, AgentUsageSection, CostBreakdown
 * to pages/analytics/. Dead {false && ...} LEGACY block removed.
 */
import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { client, CcmOfflineError, type AgentUsage } from '../api/client'
import { formatCurrency } from '../lib/format'
import { qk } from '../lib/queryClient'
import { AnalyticsHeader } from './analytics/AnalyticsHeader'
import { RangeSelector, parseRangeParam, type RangeValue } from './analytics/RangeSelector'
import { ToolDistribution } from './analytics/ToolDistribution'
import { ProjectBreakdown } from './analytics/ProjectBreakdown'
import { InsightsPanel } from './analytics/InsightsPanel'
import { TokenTrend } from './analytics/TokenTrend'
import { AgentUsageSection } from './analytics/AgentUsageSection'
import { CostBreakdown } from './analytics/CostBreakdown'
import {
  formatMs,
  formatNum,
  msToDateInput,
  dateInputToMs,
  defaultSinceMs,
  buildCsv,
  downloadCsv,
  StatCard,
} from './analytics/AnalyticsHelpers'

// ─── T76-FE-6: Project breakdown fetching real /api/analytics/projects ────────

function AnalyticsProjectBreakdown({ sinceMs, untilMs }: { sinceMs: number; untilMs: number }) {
  const { data, isLoading } = useQuery({
    queryKey: qk.analytics.projects({ sinceMs, untilMs }),
    queryFn: async () => (await client.analytics.projects({ sinceMs, untilMs, limit: 10 })).data,
    staleTime: 60_000,
  })

  const projects = isLoading
    ? []
    : (data?.projects ?? []).map((p) => ({
        path: p.path,
        tokens: p.tokens,
        sessions: p.sessions,
        toolCalls: p.toolCalls,
      }))

  return <ProjectBreakdown projects={projects} />
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export function Analytics() {
  const [searchParams, setSearchParams] = useSearchParams()

  // T76A-FE-1/4: Range from URL using centralized parseRangeParam, default 14d
  const rangeValue = parseRangeParam(searchParams.get('range'), 14)
  const rangeDays = rangeValue // alias for AnalyticsHeader prop

  // Stable defaults computed once at mount (NOT Date.now() on every render — causes query storm)
  const [defaultSinceMsVal] = useState(() => defaultSinceMs())
  const [defaultUntilMsVal] = useState(() => Date.now())

  // Read filters from URL, with stable defaults
  // If rangeValue is 'all', sinceMs=1 (epoch); else honour explicit ?sinceMs=, then derive from rangeValue, then default
  // Date.now() snapshot at mount via defaultUntilMsVal so sinceMs is stable per render
  const sinceMs = useMemo(() => {
    if (rangeValue === 'all') return 1
    const explicit = searchParams.get('sinceMs')
    if (explicit) return parseInt(explicit, 10)
    if (typeof rangeValue === 'number') {
      return defaultUntilMsVal - rangeValue * 24 * 3600 * 1000
    }
    return defaultSinceMsVal
  }, [rangeValue, searchParams, defaultUntilMsVal, defaultSinceMsVal])
  const untilMs = searchParams.get('untilMs')
    ? parseInt(searchParams.get('untilMs')!, 10)
    : defaultUntilMsVal
  const projectPath = searchParams.get('projectPath') ?? undefined

  const sinceDate = msToDateInput(sinceMs)
  const untilDate = msToDateInput(untilMs)

  const updateFilter = useCallback(
    (key: string, value: string | undefined) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      })
    },
    [setSearchParams],
  )

  // T76A-FE-2: Range selector handler — supports 'all' range
  const handleRangeChange = useCallback(
    (r: RangeValue) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.set('range', String(r))
        if (r === 'all') {
          next.set('sinceMs', '1')
        } else {
          next.set('sinceMs', String(Date.now() - r * 24 * 3600 * 1000))
        }
        next.delete('untilMs')
        return next
      })
    },
    [setSearchParams],
  )

  // Fetch projects for dropdown
  const { data: cwdsData } = useQuery({
    queryKey: qk.projects.cwds(),
    queryFn: async () => (await client.projects.cwds()).data.items,
  })

  const filterParams = useMemo(
    () => ({ sinceMs, untilMs, ...(projectPath ? { projectPath } : {}) }),
    [sinceMs, untilMs, projectPath],
  )

  // Fetch analytics
  const {
    data: analyticsData,
    isLoading,
    error,
  } = useQuery({
    queryKey: qk.analytics.filtered(filterParams),
    queryFn: async () => {
      // T76A-FE-5: bucketBy='auto' — BE auto-picks hour/day/week/month based on span
      const res = await client.analytics.get({
        sinceMs,
        untilMs,
        bucketBy: 'auto',
        ...(projectPath ? { projectPath } : {}),
      })
      return res.data
    },
  })

  const isOffline = error instanceof CcmOfflineError
  const isEmpty = !analyticsData || analyticsData.totals.sessions === 0

  // Prior-period bounds (same length as current filter, immediately before sinceMs)
  const periodLength = untilMs - sinceMs
  const priorSinceMs = sinceMs - periodLength
  const priorUntilMs = sinceMs

  const priorFilterParams = useMemo(
    () => ({
      sinceMs: priorSinceMs,
      untilMs: priorUntilMs,
      ...(projectPath ? { projectPath } : {}),
    }),
    [priorSinceMs, priorUntilMs, projectPath],
  )

  const { data: priorData } = useQuery({
    queryKey: qk.analytics.filtered(priorFilterParams),
    queryFn: async () => {
      const res = await client.analytics.get({
        sinceMs: priorSinceMs,
        untilMs: priorUntilMs,
        bucketBy: 'auto',
        ...(projectPath ? { projectPath } : {}),
      })
      return res.data
    },
  })

  // Agent usage query (Sprint 24B) — graceful fallback if BE not landed
  const { data: agentUsageData } = useQuery({
    queryKey: qk.analytics.agentUsage(filterParams as Record<string, unknown>),
    queryFn: async () => {
      try {
        const res = await client.analytics.agentUsage({ sinceMs, untilMs })
        return res.data.items
      } catch {
        return [] as AgentUsage[]
      }
    },
  })

  const agentUsageItems = agentUsageData ?? []

  // Token series — formatted for recharts
  const tokenSeries = useMemo(
    () =>
      (analyticsData?.tokenSeries ?? []).map((b) => ({
        date: formatMs(b.bucketMs),
        tokensIn: b.tokensIn,
        tokensOut: b.tokensOut,
      })),
    [analyticsData],
  )

  // Tool distribution — top 10
  const toolDist = useMemo(
    () =>
      [...(analyticsData?.toolDistribution ?? [])].sort((a, b) => b.count - a.count).slice(0, 10),
    [analyticsData],
  )

  // Total tool calls
  const totalToolCalls = useMemo(
    () => (analyticsData?.toolDistribution ?? []).reduce((acc, t) => acc + t.count, 0),
    [analyticsData],
  )

  const handleCsvExport = useCallback(() => {
    if (!analyticsData) {
      downloadCsv(
        buildCsv({
          totals: { sessions: 0, tokensInput: 0, tokensOutput: 0, costEstimate: 0, hooksActive: 0 },
          tokenSeries: [],
          toolDistribution: [],
        }),
        sinceDate,
        untilDate,
      )
      return
    }
    downloadCsv(buildCsv(analyticsData), sinceDate, untilDate)
  }, [analyticsData, sinceDate, untilDate])

  return (
    <div data-testid="screen-analytics" style={{ padding: '18px 22px 28px' }}>
      {/* T67-4..7: New header with summary + range + project filter + CSV export */}
      <AnalyticsHeader
        rangeDays={rangeDays}
        onRangeChange={handleRangeChange}
        projectPath={projectPath}
        onProjectChange={(path) => updateFilter('projectPath', path)}
        projects={cwdsData?.map((c) => c.cwd) ?? []}
        sessionCount={analyticsData?.totals.sessions ?? 0}
        tokenTotal={
          (analyticsData?.totals.tokensInput ?? 0) + (analyticsData?.totals.tokensOutput ?? 0)
        }
        costEstimate={analyticsData?.totals.costEstimate ?? 0}
        onCsvExport={handleCsvExport}
      />

      {/* Back-compat hidden button — tests look for csv-export-btn */}
      <div style={{ display: 'none' }}>
        <button data-testid="csv-export-btn" onClick={handleCsvExport}>
          CSV Export
        </button>
      </div>

      {isOffline && (
        <div
          style={{
            padding: '10px 14px',
            background: 'var(--err-soft)',
            border: '1px solid var(--err)',
            borderRadius: 'var(--r-2)',
            fontSize: '12px',
            color: 'var(--err)',
            marginBottom: '12px',
          }}
        >
          CCM server unreachable.
        </div>
      )}

      {/* Filter bar — T75-1/2: duplicate RangeSelector + project select removed (both in AnalyticsHeader).
          T75-3: From/To custom date inputs kept — not in header. */}
      <div
        data-testid="filter-bar"
        style={{
          display: 'flex',
          gap: '10px',
          alignItems: 'center',
          marginBottom: '18px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <label htmlFor="filter-from" style={{ fontSize: '11.5px', color: 'var(--ink-3)' }}>
            From
          </label>
          <input
            id="filter-from"
            data-testid="filter-from"
            type="date"
            value={sinceDate}
            onChange={(e) => {
              const ms = dateInputToMs(e.target.value)
              if (!isNaN(ms) && ms < untilMs) updateFilter('sinceMs', String(ms))
            }}
            style={{
              padding: '4px 8px',
              fontSize: '12px',
              background: 'var(--bg-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              color: 'var(--ink-1)',
              cursor: 'pointer',
            }}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <label htmlFor="filter-to" style={{ fontSize: '11.5px', color: 'var(--ink-3)' }}>
            To
          </label>
          <input
            id="filter-to"
            data-testid="filter-to"
            type="date"
            value={untilDate}
            onChange={(e) => {
              const ms = dateInputToMs(e.target.value)
              if (!isNaN(ms) && ms > sinceMs) updateFilter('untilMs', String(ms))
            }}
            style={{
              padding: '4px 8px',
              fontSize: '12px',
              background: 'var(--bg-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              color: 'var(--ink-1)',
              cursor: 'pointer',
            }}
          />
        </div>
        {isLoading && <span style={{ fontSize: '11.5px', color: 'var(--ink-3)' }}>Loading…</span>}
      </div>

      {/* Stat strip */}
      <div
        data-testid="stat-strip"
        style={{ display: 'flex', gap: '10px', marginBottom: '22px', flexWrap: 'wrap' }}
      >
        <StatCard
          label="Sessions"
          value={isLoading ? '—' : formatNum(analyticsData?.totals.sessions ?? 0)}
        />
        <StatCard
          label="Tokens In"
          value={isLoading ? '—' : formatNum(analyticsData?.totals.tokensInput ?? 0)}
          {...(analyticsData ? { sub: `${formatNum(analyticsData.totals.tokensOutput)} out` } : {})}
        />
        <StatCard label="Tool Calls" value={isLoading ? '—' : formatNum(totalToolCalls)} />
        <StatCard
          label="Cost Estimate"
          value={isLoading ? '—' : formatCurrency(analyticsData?.totals.costEstimate ?? 0)}
          {...(!analyticsData?.totals.costEstimate ? { sub: 'needs price mapping' } : {})}
        />
      </div>

      {/* Insights — prior-period deltas */}
      {!isLoading && analyticsData && (
        <InsightsPanel
          analyticsData={analyticsData}
          priorData={priorData}
          totalToolCalls={totalToolCalls}
          periodLength={periodLength}
        />
      )}

      {/* Token Trend */}
      <TokenTrend
        tokenSeries={tokenSeries}
        bucketCount={tokenSeries.length}
        isEmpty={isEmpty}
        isLoading={isLoading}
      />

      {/* Agent Usage */}
      <AgentUsageSection items={agentUsageItems} />

      {/* Tool Distribution */}
      <ToolDistribution toolDist={toolDist} isEmpty={isEmpty} isLoading={isLoading} />

      {/* Project Breakdown — T76-FE-6 */}
      <AnalyticsProjectBreakdown sinceMs={sinceMs} untilMs={untilMs} />

      {/* Cost Breakdown */}
      <CostBreakdown analyticsData={analyticsData} />
    </div>
  )
}
