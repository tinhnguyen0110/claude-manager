/**
 * ToolDistribution — tool bar chart with template colors (Sprint 67 T67-2).
 * Colors: --c-bash/--c-read/--c-edit/--c-glob/--c-task/--c-web.
 * Preserves: tool-distribution-section, tool-dist-empty testids.
 */
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts'

export interface ToolDistributionProps {
  toolDist: Array<{ toolName: string; count: number }>
  isEmpty: boolean
  isLoading: boolean
}

// Template S11 tool colors
const TOOL_COLORS: Record<string, string> = {
  Bash: 'var(--c-bash)',
  Read: 'var(--c-read)',
  Edit: 'var(--c-edit)',
  Glob: 'var(--c-glob)',
  Task: 'var(--c-task)',
  WebFetch: 'var(--c-web)',
  WebSearch: 'var(--c-web)',
}

function getToolColor(toolName: string): string {
  return TOOL_COLORS[toolName] ?? 'var(--ink-3)'
}

function formatNum(n: number | string): string {
  const num = typeof n === 'string' ? parseInt(n, 10) : n
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`
  if (num >= 1_000) return `${(num / 1_000).toFixed(0)}K`
  return String(num)
}

export function ToolDistribution({ toolDist, isEmpty, isLoading }: ToolDistributionProps) {
  return (
    <section data-testid="tool-distribution-section" style={{ marginBottom: '24px' }}>
      <div
        style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ink-0)', marginBottom: '10px' }}
      >
        Tool Distribution
        {toolDist.length > 0 && (
          <span
            style={{
              fontSize: '10.5px',
              fontWeight: 400,
              color: 'var(--ink-3)',
              marginLeft: '8px',
            }}
          >
            top {toolDist.length}
          </span>
        )}
      </div>
      {isEmpty && !isLoading ? (
        <div
          data-testid="tool-dist-empty"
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
            <BarChart data={toolDist} margin={{ top: 4, right: 16, left: 0, bottom: 40 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis
                dataKey="toolName"
                tick={{ fontSize: 9, fill: 'var(--ink-3)', angle: -35, textAnchor: 'end' }}
                interval={0}
              />
              <YAxis
                tick={{ fontSize: 10, fill: 'var(--ink-3)' }}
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
              <Bar dataKey="count" radius={[2, 2, 0, 0]}>
                {toolDist.map((entry) => (
                  <Cell key={entry.toolName} fill={getToolColor(entry.toolName)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  )
}
