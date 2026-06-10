/**
 * DangerRow — danger zone action row (Sprint 60 T60-2 extraction).
 * Behavior preserved exactly — do not modify danger zone actions.
 */
import { Icon } from '../../Shell'

export interface DangerRowProps {
  title: string
  description: string
  buttonLabel: string
  onClick: () => void
  testId: string
}

export function DangerRow({ title, description, buttonLabel, onClick, testId }: DangerRowProps) {
  return (
    <div
      data-testid={testId}
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr auto',
        alignItems: 'center',
        gap: '14px',
        padding: '8px 0',
        borderTop: '1px solid var(--border-soft)',
      }}
    >
      <div>
        <div style={{ fontSize: '12.5px', fontWeight: 500, color: 'var(--ink-1)' }}>{title}</div>
        <div style={{ fontSize: '11.5px', color: 'var(--ink-3)', marginTop: '2px' }}>
          {description}
        </div>
      </div>
      <button
        type="button"
        onClick={onClick}
        data-testid={`${testId}-btn`}
        style={{
          padding: '6px 14px',
          fontSize: '12px',
          background: 'transparent',
          color: 'var(--err)',
          border: '1px solid var(--err)',
          borderRadius: 'var(--r-2)',
          cursor: 'pointer',
          fontWeight: 500,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
        }}
      >
        <Icon name="trash" size={11} />
        {buttonLabel}
      </button>
    </div>
  )
}
