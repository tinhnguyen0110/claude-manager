/**
 * AgentUsageSection — bar chart of agent usage (Sprint 84 T84-FE-3 extraction from Analytics.tsx).
 * Extracted from Analytics.tsx. Graceful fallback if BE endpoint not landed.
 */
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import { formatNum } from './AnalyticsHelpers'
import type { AgentUsage } from '../../api/client'

const CHART_THEME = {
  grid: 'var(--border)',
  text: 'var(--ink-3)',
}

interface AgentUsageSectionProps {
  items: AgentUsage[]
}

export function AgentUsageSection({ items }: AgentUsageSectionProps) {
  return (
    <section data-testid="agent-usage-section" style={{ marginBottom: '24px' }}>
      <div
        style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ink-0)', marginBottom: '10px' }}
      >
        Agent Usage
        {items.length > 0 && (
          <span
            style={{
              fontSize: '10.5px',
              fontWeight: 400,
              color: 'var(--ink-3)',
              marginLeft: '8px',
            }}
          >
            {items.length} agent{items.length !== 1 ? 's' : ''}
          </span>
        )}
      </div>
      {items.length === 0 ? (
        <div
          data-testid="agent-usage-empty"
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
          No agent usage data — endpoint landing in Sprint 24B BE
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
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={items} margin={{ top: 4, right: 16, left: 0, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART_THEME.grid} />
              <XAxis dataKey="agentRole" tick={{ fontSize: 11, fill: CHART_THEME.text }} />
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
                formatter={(v, name) => [
                  typeof v === 'number' ? formatNum(v) : String(v ?? ''),
                  name === 'sessions'
                    ? 'Sessions'
                    : name === 'tokensIn'
                      ? 'Tokens In'
                      : 'Tokens Out',
                ]}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar dataKey="sessions" name="sessions" fill="#4e8ef7" radius={[2, 2, 0, 0]} />
              <Bar dataKey="tokensIn" name="tokensIn" fill="#a78bfa" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  )
}
