/**
 * ExecutionTypeSelector — Step 3: how does this hook execute (Sprint 56B T56B-2 extraction).
 */
import { EXECUTION_TYPES, type ExecType } from './buildHookConfig'

export interface ExecutionTypeSelectorProps {
  execType: ExecType
  onChange: (t: ExecType) => void
}

export function ExecutionTypeSelector({ execType, onChange }: ExecutionTypeSelectorProps) {
  return (
    <section data-testid="step-execution">
      <h2 style={{ margin: '0 0 12px', fontSize: '14px', fontWeight: 600 }}>
        How does this hook execute?
      </h2>
      {/* No proxy — Sprint 8E removed ccm receivers */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {EXECUTION_TYPES.map((et) => (
          <label
            key={et.value}
            data-testid={`exec-option-${et.value}`}
            style={{
              display: 'flex',
              gap: '10px',
              padding: '10px 14px',
              background: execType === et.value ? 'var(--bg-3)' : 'var(--bg-1)',
              border: `1px solid ${execType === et.value ? 'var(--accent-line, var(--border-strong))' : 'var(--border)'}`,
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
            }}
          >
            <input
              type="radio"
              name="execType"
              value={et.value}
              checked={execType === et.value}
              onChange={() => onChange(et.value)}
              style={{ marginTop: '2px' }}
            />
            <div>
              <div style={{ fontWeight: 600, fontSize: '12.5px' }}>{et.label}</div>
              <div style={{ fontSize: '11.5px', color: 'var(--ink-2)', marginTop: '2px' }}>
                {et.description}
              </div>
            </div>
          </label>
        ))}
      </div>
    </section>
  )
}
