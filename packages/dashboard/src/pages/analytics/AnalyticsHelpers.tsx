/**
 * AnalyticsHelpers — utility functions + StatCard for Analytics (Sprint 74 T74-4 extraction).
 */
import { formatCurrency } from '../../lib/format'

export function formatMs(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function formatNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`
  return String(n)
}

export function msToDateInput(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

export function dateInputToMs(s: string): number {
  return new Date(s).getTime()
}

export function defaultSinceMs(): number {
  return Date.now() - 30 * 24 * 3600 * 1000
}

export function buildCsv(data: {
  totals: {
    sessions: number
    tokensInput: number
    tokensOutput: number
    costEstimate: number
    hooksActive: number
  }
  tokenSeries: { bucketMs: number; tokensIn: number; tokensOut: number }[]
  toolDistribution: { toolName: string; count: number }[]
}): string {
  const rows: string[] = []
  rows.push('# Totals')
  rows.push('sessions,tokensInput,tokensOutput,costEstimate,hooksActive')
  rows.push(
    [
      data.totals.sessions,
      data.totals.tokensInput,
      data.totals.tokensOutput,
      data.totals.costEstimate,
      data.totals.hooksActive,
    ].join(','),
  )
  rows.push('')
  rows.push('# TokenSeries')
  rows.push('date,tokensIn,tokensOut')
  for (const b of data.tokenSeries) {
    rows.push([new Date(b.bucketMs).toISOString().slice(0, 10), b.tokensIn, b.tokensOut].join(','))
  }
  rows.push('')
  rows.push('# ToolDistribution')
  rows.push('tool,count')
  for (const t of data.toolDistribution) {
    rows.push([JSON.stringify(t.toolName), t.count].join(','))
  }
  return rows.join('\n')
}

export function downloadCsv(csv: string, from: string, to: string): void {
  const blob = new Blob([csv], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `ccm-analytics-${from}-${to}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export interface Delta {
  pct: number
  dir: 'up' | 'down' | 'same'
}

export function calcDelta(current: number, prior: number): Delta | null {
  if (prior === 0) return null
  const pct = Math.round(((current - prior) / prior) * 100)
  return { pct, dir: pct > 0 ? 'up' : pct < 0 ? 'down' : 'same' }
}

export function deltaArrow(dir: Delta['dir']): string {
  return dir === 'up' ? '↑' : dir === 'down' ? '↓' : '→'
}

export function deltaColor(dir: Delta['dir']): string {
  return dir === 'up' ? 'var(--ok)' : dir === 'down' ? 'var(--err)' : 'var(--ink-3)'
}

export function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
        flex: 1,
      }}
    >
      <div
        style={{
          fontSize: '10.5px',
          fontWeight: 500,
          color: 'var(--ink-3)',
          textTransform: 'uppercase',
          letterSpacing: '.05em',
        }}
      >
        {label}
      </div>
      <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--ink-0)', lineHeight: 1.2 }}>
        {value}
      </div>
      {sub && <div style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>{sub}</div>}
    </div>
  )
}
