/**
 * RootConditionTypeSelector — root condition type toggle (Sprint 56B T56B-8 extraction).
 */
import type { RuleCondition } from '../../../../api/client'
import { newLeaf } from './rule-types'

export interface RootConditionTypeSelectorProps {
  condition: RuleCondition
  onChange: (c: RuleCondition) => void
}

export function RootConditionTypeSelector({ condition, onChange }: RootConditionTypeSelectorProps) {
  const currentType =
    condition.kind === 'and' || condition.kind === 'or' || condition.kind === 'not'
      ? condition.kind
      : 'leaf'

  return (
    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginBottom: '8px' }}>
      <span style={{ fontSize: '11.5px', color: 'var(--ink-2)', fontWeight: 500 }}>Root:</span>
      {(['leaf', 'and', 'or', 'not'] as const).map((t) => (
        <button
          key={t}
          onClick={() => {
            if (t === currentType) return
            if (t === 'leaf') onChange(newLeaf())
            else if (t === 'and') onChange({ kind: 'and', children: [newLeaf()] })
            else if (t === 'or') onChange({ kind: 'or', children: [newLeaf()] })
            else onChange({ kind: 'not', child: newLeaf() })
          }}
          style={{
            padding: '3px 8px',
            fontSize: '11px',
            fontFamily: 'var(--font-mono)',
            background: currentType === t ? 'var(--accent)' : 'var(--bg-3)',
            color: currentType === t ? '#1a0d07' : 'var(--ink-2)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
            fontWeight: currentType === t ? 600 : 400,
          }}
        >
          {t === 'leaf' ? 'Single' : t.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
