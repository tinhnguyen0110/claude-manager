/**
 * TodayActivity — "Today's activity" right-panel (Sprint 25A T25A-3).
 *
 * Shows hourly token sparkline + key summary stats for today.
 * Uses /api/analytics?sinceMs=startOfToday.
 */
import { Fragment, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BarChart, Bar, ResponsiveContainer, Tooltip } from 'recharts'
import { client } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { formatProjectName } from '../../lib/format'

function formatNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}k`
  return String(n)
}

/** Sprint 38 T38-6: format ms duration as HH:MM:SS. */
function formatDuration(ms: number): string {
  const secs = Math.floor(ms / 1000)
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

export interface TodayActivityProps {
  'data-testid'?: string
}

export function TodayActivity({ 'data-testid': testId }: TodayActivityProps) {
  // Stable sinceMs (Sprint 24 lesson — never put Date.now() in render)
  const [sinceMs] = useState(() => new Date().setHours(0, 0, 0, 0))

  // Sprint 38D: bucketBy='hour' so today's chart renders 24 hourly bars
  // matching template s01 (was 1 daily bucket — single near-invisible bar).
  const { data, isLoading } = useQuery({
    queryKey: qk.analytics.filtered({ sinceMs, bucketBy: 'hour' }),
    queryFn: async () => {
      const res = await client.analytics.get({ sinceMs, bucketBy: 'hour' })
      return res.data
    },
  })

  // Sprint 38 T38-6: sessions list dedup'd via React Query — same key as
  // GlobalStats + ActiveSessionsCards so we don't hit the endpoint thrice.
  const { data: sessionsData } = useQuery({
    queryKey: qk.sessions.list({ limit: 50 }),
    queryFn: async () => (await client.sessions.list({ limit: 50 })).data,
  })

  const tokenSeries = data?.tokenSeries ?? []
  const toolDist = data?.toolDistribution ?? []
  const chartData = tokenSeries.map((b) => ({
    t: new Date(b.bucketMs).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
    total: b.tokensIn + b.tokensOut,
  }))

  // Summary stats
  const peakBucket = tokenSeries.reduce<(typeof tokenSeries)[0] | null>(
    (best, b) => (!best || b.tokensIn + b.tokensOut > best.tokensIn + best.tokensOut ? b : best),
    null,
  )
  const topTool = [...toolDist].sort((a, b) => b.count - a.count)[0]

  // Sprint 38 T38-6: longest run = active session with the largest elapsed
  // time since startedAt. Falls back to longest ended session if none active.
  const sessions = sessionsData?.items ?? []
  const longestRun = sessions.reduce<{ ms: number; project: string } | null>((best, s) => {
    const endMs = s.endedAt ?? Date.now()
    const elapsed = endMs - s.startedAt
    if (elapsed <= 0) return best
    if (!best || elapsed > best.ms) {
      return { ms: elapsed, project: formatProjectName(s.projectPath ?? 'unknown') }
    }
    return best
  }, null)

  // T81-FE-1: top entrypoint (replaces "top agent — coming soon")
  const entrypointCounts = sessions.reduce<Record<string, number>>((acc, s) => {
    const ep = (s as { entrypoint?: string | null }).entrypoint ?? null
    if (!ep) return acc
    acc[ep] = (acc[ep] ?? 0) + 1
    return acc
  }, {})
  const topEntrypoint = Object.entries(entrypointCounts).sort((a, b) => b[1] - a[1])[0] ?? null

  const kv: [string, React.ReactNode][] = [
    [
      'peak hour',
      peakBucket
        ? `${new Date(peakBucket.bucketMs).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} · ${formatNum(peakBucket.tokensIn + peakBucket.tokensOut)} tokens`
        : '—',
    ],
    [
      'top tool',
      topTool ? (
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11.5px' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '1px 5px',
              borderRadius: 'var(--r-2)',
              background: 'var(--bg-4)',
              color: 'var(--accent)',
              fontSize: '10.5px',
            }}
          >
            {topTool.toolName}
          </span>{' '}
          {topTool.count} calls
        </span>
      ) : (
        '—'
      ),
    ],
    [
      'top source',
      topEntrypoint ? (
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11.5px' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '1px 5px',
              borderRadius: 'var(--r-2)',
              background: 'var(--bg-4)',
              color: 'var(--ink-1)',
              fontSize: '10.5px',
            }}
          >
            {topEntrypoint[0]}
          </span>{' '}
          {topEntrypoint[1]} conversation{topEntrypoint[1] !== 1 ? 's' : ''}
        </span>
      ) : (
        '—'
      ),
    ],
    [
      'longest run',
      longestRun ? (
        <span style={{ fontFamily: 'var(--font-mono)' }}>
          {formatDuration(longestRun.ms)}{' '}
          <span style={{ color: 'var(--ink-3)' }}>({longestRun.project})</span>
        </span>
      ) : (
        '—'
      ),
    ],
  ]

  const now = new Date()
  const timeLabel = `UTC${now.getTimezoneOffset() <= 0 ? '+' : ''}${-now.getTimezoneOffset() / 60} · 00:00–now`

  return (
    <div
      data-testid={testId ?? 'today-activity'}
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 14px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <h3 style={{ margin: 0, fontSize: '12px', fontWeight: 600 }}>Today&apos;s activity</h3>
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)', fontFamily: 'var(--font-mono)' }}>
          {timeLabel}
        </span>
      </div>

      <div style={{ padding: '14px' }}>
        {/* Sparkline */}
        {isLoading ? (
          <div
            style={{
              height: 90,
              background: 'var(--bg-3)',
              borderRadius: 'var(--r-2)',
              marginBottom: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--ink-3)',
              fontSize: '11px',
            }}
          >
            Loading…
          </div>
        ) : chartData.length === 0 ? (
          <div
            style={{
              height: 90,
              background: 'var(--bg-3)',
              borderRadius: 'var(--r-2)',
              marginBottom: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--ink-3)',
              fontSize: '11px',
            }}
          >
            No token activity today
          </div>
        ) : (
          <div style={{ height: 90, marginBottom: '10px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 2, right: 2, left: 2, bottom: 2 }}>
                {/* Sprint 38C: minPointSize ensures visible bar even when
                    single-bucket today (analytics is daily-bucketed; hourly
                    is BE work for Sprint 38D). */}
                <Bar dataKey="total" fill="var(--accent)" radius={1} minPointSize={3} />
                <Tooltip
                  contentStyle={{
                    background: 'var(--bg-3)',
                    border: '1px solid var(--border)',
                    borderRadius: '4px',
                    fontSize: '10px',
                  }}
                  formatter={(v) => [
                    typeof v === 'number' ? formatNum(v) : String(v ?? ''),
                    'tokens',
                  ]}
                  labelFormatter={(l) => String(l ?? '')}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Time axis labels — Sprint 38E: 3h step (was 6h) for sharper read */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '10px',
            color: 'var(--ink-3)',
            fontFamily: 'var(--font-mono)',
            marginBottom: '14px',
          }}
        >
          <span>00:00</span>
          <span>03:00</span>
          <span>06:00</span>
          <span>09:00</span>
          <span>12:00</span>
          <span>15:00</span>
          <span>18:00</span>
          <span>21:00</span>
          <span>now</span>
        </div>

        {/* KV list */}
        <dl
          style={{
            margin: 0,
            display: 'grid',
            gridTemplateColumns: 'auto 1fr',
            gap: '5px 12px',
          }}
        >
          {kv.map(([key, val]) => (
            <Fragment key={key}>
              <dt
                style={{
                  fontSize: '11px',
                  color: 'var(--ink-3)',
                  fontFamily: 'var(--font-mono)',
                  whiteSpace: 'nowrap',
                }}
              >
                {key}
              </dt>
              <dd
                style={{
                  margin: 0,
                  fontSize: '11.5px',
                  color: 'var(--ink-1)',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {val}
              </dd>
            </Fragment>
          ))}
        </dl>
      </div>
    </div>
  )
}
