/**
 * FlagToggleRow — single toggle row (Sprint 74 T74-1 extraction from SettingsFeatureFlags.tsx).
 * Preserves: flag-{key.toLowerCase()} data-testid.
 */
import type { FlagField } from './flag-config'

function DangerPill() {
  return (
    <span
      style={{
        padding: '1px 6px',
        fontSize: '10px',
        background: 'var(--warn-soft)',
        border: '1px solid #4a3a1f',
        borderRadius: '999px',
        color: 'var(--warn)',
        fontWeight: 500,
        display: 'inline-flex',
        alignItems: 'center',
        gap: '3px',
      }}
    >
      ⚠ caution
    </span>
  )
}

function BetaPill() {
  return (
    <span
      style={{
        padding: '1px 6px',
        fontSize: '10px',
        background: 'var(--bg-3)',
        border: '1px solid var(--border)',
        borderRadius: '999px',
        color: 'var(--ink-3)',
        fontWeight: 500,
      }}
    >
      beta
    </span>
  )
}

export interface FlagToggleRowProps {
  field: FlagField
  value: boolean
  onToggle: (field: FlagField, newValue: boolean) => void
}

export function FlagToggleRow({ field, value, onToggle }: FlagToggleRowProps) {
  return (
    <div
      data-testid={`flag-${field.key.toLowerCase()}`}
      style={{
        display: 'grid',
        gridTemplateColumns: 'auto 1fr auto',
        gap: '12px',
        padding: '12px 14px',
        borderTop: '1px solid var(--border-soft)',
        alignItems: 'flex-start',
        background: field.dangerous ? 'var(--warn-soft)' : 'transparent',
      }}
    >
      {/* Toggle */}
      <button
        role="switch"
        aria-checked={value}
        aria-label={field.label}
        onClick={() => onToggle(field, !value)}
        style={{
          width: '28px',
          height: '16px',
          borderRadius: '999px',
          background: value ? 'var(--ok)' : 'var(--bg-4)',
          border: 'none',
          cursor: 'pointer',
          position: 'relative',
          padding: 0,
          marginTop: '2px',
          flexShrink: 0,
          transition: 'background 200ms',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: '2px',
            left: value ? '14px' : '2px',
            width: '12px',
            height: '12px',
            borderRadius: '50%',
            background: '#fff',
            transition: 'left 200ms',
            display: 'block',
          }}
        />
      </button>

      {/* Label + description */}
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '3px' }}>
          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--ink-0)' }}>
            {field.label}
          </span>
          {field.beta && <BetaPill />}
          {field.dangerous && <DangerPill />}
        </div>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10.5px',
            color: 'var(--ink-3)',
            marginBottom: '4px',
          }}
        >
          {field.key}
        </div>
        <div style={{ fontSize: '11.5px', color: 'var(--ink-2)', lineHeight: 1.5 }}>
          {field.desc}
        </div>
      </div>

      {/* Current value */}
      <span
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '10.5px',
          color: value ? 'var(--ok)' : 'var(--ink-3)',
          whiteSpace: 'nowrap',
          marginTop: '4px',
        }}
      >
        = &quot;{value ? '1' : '0'}&quot;
      </span>
    </div>
  )
}
