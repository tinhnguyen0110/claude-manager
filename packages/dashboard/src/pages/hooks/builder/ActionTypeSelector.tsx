/**
 * ActionTypeSelector — Step 4: what action does this hook take (Sprint 56B T56B-2 extraction).
 */
import { ACTION_TYPES, type ActionType } from './buildHookConfig'

export interface ActionTypeSelectorProps {
  actionType: ActionType
  onChange: (a: ActionType) => void
}

export function ActionTypeSelector({ actionType, onChange }: ActionTypeSelectorProps) {
  return (
    <section data-testid="step-action">
      <h2 style={{ margin: '0 0 12px', fontSize: '14px', fontWeight: 600 }}>
        What action does this hook take?
      </h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {ACTION_TYPES.map((at) => (
          <label
            key={at.value}
            data-testid={`action-option-${at.value}`}
            style={{
              display: 'flex',
              gap: '10px',
              padding: '10px 14px',
              background: actionType === at.value ? 'var(--bg-3)' : 'var(--bg-1)',
              border: `1px solid ${actionType === at.value ? 'var(--accent-line, var(--border-strong))' : 'var(--border)'}`,
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
            }}
          >
            <input
              type="radio"
              name="actionType"
              value={at.value}
              checked={actionType === at.value}
              onChange={() => onChange(at.value)}
              style={{ marginTop: '2px' }}
            />
            <div>
              <div style={{ fontWeight: 600, fontSize: '12.5px' }}>{at.label}</div>
              <div style={{ fontSize: '11.5px', color: 'var(--ink-2)', marginTop: '2px' }}>
                {at.description}
              </div>
            </div>
          </label>
        ))}
      </div>
    </section>
  )
}
