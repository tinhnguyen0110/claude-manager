/**
 * ConditionEditor — recursive condition tree editor (Sprint 56B T56B-7 extraction).
 *
 * CRITICAL: self-imports for recursion. Extracted from RuleBuilder.tsx.
 * Recursion: AND/OR groups call <ConditionEditor> children recursively.
 * Tested with 3-deep nested conditions in Chrome.
 */
import type { RuleCondition, MatcherCondition } from '../../../../api/client'
import { LEAF_KINDS, newLeaf, type LeafKind } from './rule-types'

// Self-import path — enables recursion when imported as module
// React components using their own name in JSX resolve via module scope
export interface ConditionEditorProps {
  condition: RuleCondition
  onChange: (c: RuleCondition) => void
  depth?: number
}

const inputStyle: React.CSSProperties = {
  padding: '5px 8px',
  fontSize: '12px',
  background: 'var(--bg-1)',
  border: '1px solid var(--border-strong)',
  borderRadius: 'var(--r-2)',
  color: 'var(--ink-0)',
  fontFamily: 'var(--font-mono)',
}

export function ConditionEditor({ condition, onChange, depth = 0 }: ConditionEditorProps) {
  if (condition.kind === 'and' || condition.kind === 'or') {
    const groupKind = condition.kind
    return (
      <div
        style={{
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-2)',
          padding: '10px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          marginLeft: depth > 0 ? '16px' : 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <select
            value={groupKind}
            onChange={(e) => {
              const k = e.target.value as 'and' | 'or'
              onChange({ ...condition, kind: k })
            }}
            style={inputStyle}
          >
            <option value="and">AND</option>
            <option value="or">OR</option>
          </select>
          <span style={{ fontSize: '11px', color: 'var(--ink-3)' }}>
            group ({condition.children.length})
          </span>
        </div>
        {condition.children.map((child, i) => (
          <div key={i} style={{ display: 'flex', gap: '6px', alignItems: 'flex-start' }}>
            <div style={{ flex: 1 }}>
              {/* Recursive call — resolved via module export */}
              <ConditionEditor
                condition={child}
                onChange={(c) => {
                  const next = [...condition.children]
                  next[i] = c
                  onChange({ ...condition, children: next })
                }}
                depth={depth + 1}
              />
            </div>
            <button
              onClick={() => {
                const next = condition.children.filter((_, j) => j !== i)
                onChange({ ...condition, children: next.length > 0 ? next : [newLeaf()] })
              }}
              title="Remove"
              style={{
                padding: '3px 6px',
                fontSize: '11px',
                background: 'transparent',
                color: 'var(--err)',
                border: '1px solid transparent',
                borderRadius: 'var(--r-2)',
                cursor: 'pointer',
                marginTop: '4px',
              }}
            >
              ✕
            </button>
          </div>
        ))}
        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            onClick={() => onChange({ ...condition, children: [...condition.children, newLeaf()] })}
            style={{
              padding: '3px 10px',
              fontSize: '11px',
              background: 'var(--bg-3)',
              color: 'var(--ink-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
            }}
          >
            + matcher
          </button>
          <button
            onClick={() =>
              onChange({
                ...condition,
                children: [...condition.children, { kind: 'and', children: [newLeaf()] }],
              })
            }
            style={{
              padding: '3px 10px',
              fontSize: '11px',
              background: 'var(--bg-3)',
              color: 'var(--ink-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
            }}
          >
            + group
          </button>
        </div>
      </div>
    )
  }

  if (condition.kind === 'not') {
    return (
      <div
        style={{
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-2)',
          padding: '10px',
          marginLeft: depth > 0 ? '16px' : 0,
        }}
      >
        <span
          style={{
            fontSize: '11px',
            color: 'var(--ink-3)',
            fontFamily: 'var(--font-mono)',
            marginBottom: '6px',
            display: 'block',
          }}
        >
          NOT
        </span>
        <ConditionEditor
          condition={condition.child}
          onChange={(c) => onChange({ kind: 'not', child: c })}
          depth={depth + 1}
        />
      </div>
    )
  }

  // Leaf matcher
  const leaf = condition as MatcherCondition
  return (
    <div
      style={{
        display: 'flex',
        gap: '6px',
        alignItems: 'center',
        flexWrap: 'wrap',
        marginLeft: depth > 0 ? '16px' : 0,
      }}
    >
      <select
        data-testid="condition-kind-select"
        value={leaf.kind}
        onChange={(e) => onChange({ ...leaf, kind: e.target.value as LeafKind })}
        style={inputStyle}
      >
        {LEAF_KINDS.map((k) => (
          <option key={k} value={k}>
            {k}
          </option>
        ))}
      </select>
      <input
        data-testid="condition-field-input"
        type="text"
        value={leaf.field}
        onChange={(e) => onChange({ ...leaf, field: e.target.value })}
        placeholder="field (e.g. tool_name)"
        style={{ ...inputStyle, minWidth: '140px' }}
      />
      {leaf.kind === 'in' ? (
        <input
          data-testid="condition-values-input"
          type="text"
          value={(leaf.values ?? []).join(', ')}
          onChange={(e) =>
            onChange({ ...leaf, values: e.target.value.split(',').map((v) => v.trim()) })
          }
          placeholder="val1, val2, ..."
          style={{ ...inputStyle, minWidth: '160px' }}
        />
      ) : leaf.kind === 'regex' ? (
        <input
          data-testid="condition-pattern-input"
          type="text"
          value={leaf.pattern ?? ''}
          onChange={(e) => onChange({ ...leaf, pattern: e.target.value })}
          placeholder="regex pattern"
          style={{ ...inputStyle, minWidth: '160px' }}
        />
      ) : (
        <input
          data-testid="condition-value-input"
          type="text"
          value={leaf.value ?? ''}
          onChange={(e) => onChange({ ...leaf, value: e.target.value })}
          placeholder="value"
          style={{ ...inputStyle, minWidth: '120px' }}
        />
      )}
    </div>
  )
}
