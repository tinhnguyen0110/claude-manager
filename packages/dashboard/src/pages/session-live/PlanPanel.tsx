/**
 * PlanPanel — displays the latest plan content for a session.
 * Highlights the active step if detectable.
 */
import type { Plan } from '../../api/client'
import { Icon } from '../../Shell'

export interface PlanPanelProps {
  plan: Plan | null
  loading?: boolean
  'data-testid'?: string
}

export function PlanPanel({ plan, loading = false, 'data-testid': testId }: PlanPanelProps) {
  return (
    <div
      data-testid={testId}
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 14px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <h3
          style={{
            margin: 0,
            fontSize: '12px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Icon name="plan" size={12} /> Plan
        </h3>
        {plan != null && (
          <span
            style={{ fontSize: '10.5px', color: 'var(--ink-3)', fontFamily: 'var(--font-mono)' }}
          >
            v{plan.version}
          </span>
        )}
      </div>

      <div style={{ padding: '12px 14px' }}>
        {loading ? (
          <div style={{ color: 'var(--ink-3)', fontSize: '12px' }}>Loading plan…</div>
        ) : plan == null ? (
          <div
            data-testid={testId != null ? `${testId}-empty` : 'plan-empty'}
            style={{ color: 'var(--ink-3)', fontSize: '12px', fontStyle: 'italic' }}
          >
            No plan yet. Claude will generate a plan as the session progresses.
          </div>
        ) : (
          <pre
            data-testid={testId != null ? `${testId}-content` : 'plan-content'}
            style={{
              margin: 0,
              fontFamily: 'var(--font-mono)',
              fontSize: '11.5px',
              color: 'var(--ink-1)',
              lineHeight: '1.55',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              maxHeight: '300px',
              overflowY: 'auto',
            }}
          >
            {plan.content}
          </pre>
        )}
      </div>
    </div>
  )
}
