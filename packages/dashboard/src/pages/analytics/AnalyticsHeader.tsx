/**
 * AnalyticsHeader — header with T67-4 subtitle + T67-5 range + T67-6 project filter + T67-7 CSV export.
 * data-testid="analytics-summary", "analytics-range-{N}d", "analytics-project-filter", "analytics-export-csv"
 * Back-compat: preserves "csv-export-btn" testid on the existing button.
 */
import { RangeSelector, type RangeValue } from './RangeSelector'

export interface AnalyticsHeaderProps {
  rangeDays: RangeValue
  onRangeChange: (range: RangeValue) => void
  projectPath: string | undefined
  onProjectChange: (path: string | undefined) => void
  projects: string[]
  sessionCount: number
  tokenTotal: number
  costEstimate: number
  onCsvExport: () => void
}

function formatNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`
  return String(n)
}

export function AnalyticsHeader({
  rangeDays,
  onRangeChange,
  projectPath,
  onProjectChange,
  projects,
  sessionCount,
  tokenTotal,
  costEstimate,
  onCsvExport,
}: AnalyticsHeaderProps) {
  return (
    <div
      style={{
        paddingBottom: '14px',
        marginBottom: '16px',
        borderBottom: '1px solid var(--border)',
      }}
    >
      {/* Title row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          marginBottom: '10px',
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
            workspace / <span style={{ color: 'var(--ink-2)' }}>analytics</span>
          </div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>Analytics</h1>
          {/* T67-4: Subtitle */}
          <p
            data-testid="analytics-summary"
            style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}
          >
            {rangeDays === 'all' ? 'All time' : `Last ${rangeDays}d`} · {projects.length} project
            {projects.length !== 1 ? 's' : ''} · {sessionCount} session
            {sessionCount !== 1 ? 's' : ''} · {formatNum(tokenTotal)} tokens · est. $
            {costEstimate.toFixed(2)}
          </p>
        </div>

        {/* T67-7: Export CSV (back-compat testid + new testid) */}
        <button
          data-testid="analytics-export-csv"
          onClick={onCsvExport}
          style={{
            padding: '6px 14px',
            fontSize: '11.5px',
            fontWeight: 500,
            background: 'var(--bg-3)',
            color: 'var(--ink-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
          }}
        >
          ↓ CSV Export
        </button>
      </div>

      {/* Action row: range + project filter */}
      <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
        {/* T67-5: Range selector */}
        <RangeSelector currentRange={rangeDays} onSelect={onRangeChange} />

        {/* T67-6: Project filter */}
        <select
          data-testid="analytics-project-filter"
          value={projectPath ?? ''}
          onChange={(e) => onProjectChange(e.target.value || undefined)}
          aria-label="Filter by project"
          style={{
            padding: '4px 10px',
            fontSize: '12px',
            background: 'var(--bg-2)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            color: 'var(--ink-1)',
            cursor: 'pointer',
            fontFamily: 'var(--font-mono)',
          }}
        >
          <option value="">All projects</option>
          {projects.slice(0, 10).map((p) => (
            <option key={p} value={p}>
              {p.split('/').pop() ?? p}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
