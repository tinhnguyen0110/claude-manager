/**
 * CostBreakdown — cost breakdown section (Sprint 84 T84-FE-3 extraction from Analytics.tsx).
 * Shows total cost + per-session / per-M-token averages, or empty state.
 */
import { formatCurrency } from '../../lib/format'
import { formatNum } from './AnalyticsHelpers'
import type { AnalyticsSummary } from '../../api/client'

interface CostBreakdownProps {
  analyticsData?: AnalyticsSummary | undefined
}

export function CostBreakdown({ analyticsData }: CostBreakdownProps) {
  const cost = analyticsData?.totals.costEstimate ?? 0

  return (
    <section data-testid="cost-breakdown-section">
      <div
        style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ink-0)', marginBottom: '10px' }}
      >
        Cost Breakdown
      </div>
      {cost > 0 && analyticsData ? (
        <div
          style={{
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-3)',
            padding: '20px 24px',
          }}
        >
          <div
            style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '12px' }}
          >
            <span
              style={{
                fontSize: '28px',
                fontWeight: 700,
                fontFamily: 'var(--font-mono)',
                color: 'var(--ink-0)',
              }}
            >
              {formatCurrency(cost)}
            </span>
            <span style={{ fontSize: '12px', color: 'var(--ink-3)' }}>total for period</span>
          </div>
          <div
            style={{ fontSize: '11.5px', color: 'var(--ink-3)', fontFamily: 'var(--font-mono)' }}
          >
            {formatCurrency(cost / Math.max(analyticsData.totals.sessions, 1))} avg / session ·{' '}
            {formatCurrency(
              analyticsData.totals.tokensInput + analyticsData.totals.tokensOutput > 0
                ? cost /
                    ((analyticsData.totals.tokensInput + analyticsData.totals.tokensOutput) /
                      1_000_000)
                : 0,
            )}{' '}
            per M tokens
          </div>
          <div
            style={{
              marginTop: '12px',
              padding: '8px 10px',
              background: 'var(--bg-3)',
              borderRadius: 'var(--r-2)',
              fontSize: '11px',
              color: 'var(--ink-3)',
            }}
          >
            💡 Per-model breakdown coming soon — provider price mapping in progress
          </div>
        </div>
      ) : (
        <div
          data-testid="cost-breakdown-empty"
          style={{
            padding: '24px',
            textAlign: 'center',
            color: 'var(--ink-3)',
            fontSize: '12px',
            background: 'var(--bg-2)',
            borderRadius: 'var(--r-3)',
            border: '1px solid var(--border)',
          }}
        >
          <div style={{ fontSize: '20px', marginBottom: '8px' }}>💰</div>
          <div style={{ fontWeight: 500, color: 'var(--ink-2)', marginBottom: '4px' }}>
            Cost data not yet available
          </div>
          <div style={{ fontSize: '11px' }}>
            Provider price mapping pending — cost per token not configured
          </div>
        </div>
      )}
    </section>
  )
}
