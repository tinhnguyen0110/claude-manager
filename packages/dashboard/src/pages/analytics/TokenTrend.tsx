/**
 * TokenTrend — line chart of token usage over time (Sprint 84 T84-FE-3 extraction).
 * Extracted from Analytics.tsx.
 */
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import { formatNum } from './AnalyticsHelpers'

const CHART_THEME = {
  tokensIn: '#4e8ef7',
  tokensOut: '#f7934e',
  grid: 'var(--border)',
  text: 'var(--ink-3)',
}

interface TokenTrendProps {
  tokenSeries: Array<{ date: string; tokensIn: number; tokensOut: number }>
  bucketCount: number
  isEmpty: boolean
  isLoading: boolean
}

export function TokenTrend({ tokenSeries, bucketCount, isEmpty, isLoading }: TokenTrendProps) {
  return (
    <section data-testid="token-trend-section" style={{ marginBottom: '24px' }}>
      <div
        style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ink-0)', marginBottom: '10px' }}
      >
        Token Trend
        {!isLoading && bucketCount > 0 && (
          <span
            style={{
              fontSize: '10.5px',
              fontWeight: 400,
              color: 'var(--ink-3)',
              marginLeft: '8px',
            }}
          >
            {bucketCount} buckets
          </span>
        )}
      </div>
      {isEmpty && !isLoading ? (
        <div
          data-testid="token-trend-empty"
          style={{
            padding: '30px',
            textAlign: 'center',
            color: 'var(--ink-3)',
            fontSize: '12px',
            background: 'var(--bg-2)',
            borderRadius: 'var(--r-3)',
            border: '1px solid var(--border)',
          }}
        >
          No data for selected range
        </div>
      ) : (
        <div
          style={{
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-3)',
            padding: '14px',
          }}
        >
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={tokenSeries} margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART_THEME.grid} />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 10, fill: CHART_THEME.text }}
                interval="preserveStartEnd"
              />
              <YAxis
                tick={{ fontSize: 10, fill: CHART_THEME.text }}
                tickFormatter={formatNum}
                width={48}
              />
              <Tooltip
                contentStyle={{
                  background: 'var(--bg-3)',
                  border: '1px solid var(--border)',
                  borderRadius: '4px',
                  fontSize: '11px',
                }}
                formatter={(v) => (typeof v === 'number' ? formatNum(v) : String(v ?? ''))}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Line
                type="monotone"
                dataKey="tokensIn"
                name="Tokens In"
                stroke={CHART_THEME.tokensIn}
                dot={false}
                strokeWidth={2}
              />
              <Line
                type="monotone"
                dataKey="tokensOut"
                name="Tokens Out"
                stroke={CHART_THEME.tokensOut}
                dot={false}
                strokeWidth={2}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  )
}
