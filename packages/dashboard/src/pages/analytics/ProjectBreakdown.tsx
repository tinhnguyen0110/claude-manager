/**
 * ProjectBreakdown — top 5 projects by tokens (Sprint 67 T67-2).
 * Sprint 76 T76-FE-6: updated to show toolCalls from real /api/analytics/projects endpoint.
 */
export interface ProjectBreakdownProps {
  projects: Array<{ path: string; tokens: number; sessions: number; toolCalls?: number }>
}

function formatNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`
  return String(n)
}

export function ProjectBreakdown({ projects }: ProjectBreakdownProps) {
  const top5 = [...projects].sort((a, b) => b.tokens - a.tokens).slice(0, 5)

  if (top5.length === 0) {
    return (
      <section data-testid="project-breakdown-section" style={{ marginBottom: '24px' }}>
        <div
          style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ink-0)', marginBottom: '10px' }}
        >
          Project Breakdown
        </div>
        <div
          data-testid="project-breakdown-empty"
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
          No project data for selected range
        </div>
      </section>
    )
  }

  const maxTokens = top5[0]!.tokens || 1

  return (
    <section data-testid="project-breakdown-section" style={{ marginBottom: '24px' }}>
      <div
        style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ink-0)', marginBottom: '10px' }}
      >
        Project Breakdown
        <span
          style={{ fontSize: '10.5px', fontWeight: 400, color: 'var(--ink-3)', marginLeft: '8px' }}
        >
          top {top5.length}
        </span>
      </div>
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          overflow: 'hidden',
        }}
      >
        {top5.map((p, i) => {
          const pct = Math.round((p.tokens / maxTokens) * 100)
          return (
            <div
              key={p.path}
              data-testid={`project-row-${i}`}
              style={{
                padding: '10px 14px',
                borderTop: i === 0 ? 'none' : '1px solid var(--border-soft)',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
            >
              <div
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <span
                  style={{
                    fontSize: '11.5px',
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--ink-1)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    flex: 1,
                  }}
                >
                  {p.path.split('/').pop() ?? p.path}
                </span>
                <span
                  style={{
                    fontSize: '10.5px',
                    color: 'var(--ink-3)',
                    marginLeft: '8px',
                    flexShrink: 0,
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {formatNum(p.tokens)}t · {p.sessions} sess
                  {p.toolCalls != null ? ` · ${formatNum(p.toolCalls)} calls` : ''}
                </span>
              </div>
              <div
                style={{
                  height: '4px',
                  background: 'var(--bg-3)',
                  borderRadius: '999px',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${pct}%`,
                    background: 'var(--accent)',
                    borderRadius: '999px',
                  }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
