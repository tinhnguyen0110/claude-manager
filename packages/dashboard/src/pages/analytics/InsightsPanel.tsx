/**
 * InsightsPanel — prior-period delta cards (Sprint 84 T84-FE-3 extraction from Analytics.tsx).
 * Shows sessions / tokens / tool calls vs prior period.
 */
import { formatNum, calcDelta, deltaArrow, deltaColor } from './AnalyticsHelpers'
import type { AnalyticsSummary } from '../../api/client'

interface InsightsPanelProps {
  analyticsData: AnalyticsSummary
  priorData?: AnalyticsSummary | undefined
  totalToolCalls: number
  periodLength: number
}

export function InsightsPanel({
  analyticsData,
  priorData,
  totalToolCalls,
  periodLength,
}: InsightsPanelProps) {
  const days = Math.round(periodLength / 86400000)

  const rows = [
    {
      label: 'Sessions',
      current: analyticsData.totals.sessions,
      prior: priorData?.totals.sessions ?? 0,
    },
    {
      label: 'Tokens (in+out)',
      current: analyticsData.totals.tokensInput + analyticsData.totals.tokensOutput,
      prior: priorData ? priorData.totals.tokensInput + priorData.totals.tokensOutput : 0,
    },
    {
      label: 'Tool Calls',
      current: totalToolCalls,
      prior: priorData ? priorData.toolDistribution.reduce((s, t) => s + t.count, 0) : 0,
    },
  ]

  return (
    <section data-testid="insights-panel" style={{ marginBottom: '22px' }}>
      <div
        style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ink-0)', marginBottom: '10px' }}
      >
        Insights
        <span
          style={{ fontSize: '10.5px', fontWeight: 400, color: 'var(--ink-3)', marginLeft: '8px' }}
        >
          vs prior {days}-day period
        </span>
      </div>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        {rows.map(({ label, current, prior }) => {
          const delta = calcDelta(current, prior)
          return (
            <div
              key={label}
              style={{
                background: 'var(--bg-2)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--r-3)',
                padding: '12px 16px',
                flex: 1,
                minWidth: '180px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
            >
              <div
                style={{
                  fontSize: '10.5px',
                  color: 'var(--ink-3)',
                  fontWeight: 500,
                  textTransform: 'uppercase',
                  letterSpacing: '.05em',
                }}
              >
                {label}
              </div>
              <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--ink-0)' }}>
                {formatNum(current)}
              </div>
              <div style={{ fontSize: '11.5px', fontFamily: 'var(--font-mono)' }}>
                {delta == null ? (
                  <span style={{ color: 'var(--ink-3)' }}>first period — no prior data</span>
                ) : (
                  <span style={{ color: deltaColor(delta.dir) }}>
                    {deltaArrow(delta.dir)} {Math.abs(delta.pct)}% vs prior period
                    <span style={{ color: 'var(--ink-3)', marginLeft: '6px' }}>
                      (was {formatNum(prior)})
                    </span>
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
