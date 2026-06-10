/**
 * FlagSegmentedRow — segmented control field renderer extracted from SettingsFeatureFlags (Sprint 84 T84-FE-2).
 * Preserves: flag-{key.toLowerCase()} data-testid.
 */
import type { FlagField } from './flag-config'

export interface FlagSegmentedRowProps {
  field: FlagField
  value: unknown
  onChange: (field: FlagField, value: string) => void
}

export function FlagSegmentedRow({ field, value, onChange }: FlagSegmentedRowProps) {
  return (
    <div
      data-testid={`flag-${field.key.toLowerCase()}`}
      style={{
        padding: '10px 14px',
        borderTop: '1px solid var(--border-soft)',
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
      }}
    >
      <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}>
        {field.label ?? field.key}
      </label>
      <div
        role="group"
        aria-label={field.label ?? field.key}
        style={{
          display: 'flex',
          gap: '2px',
          background: 'var(--bg-1)',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--r-2)',
          padding: '2px',
        }}
      >
        {field.options?.map((opt) => (
          <button
            key={opt}
            aria-pressed={value === opt}
            onClick={() => onChange(field, opt)}
            style={{
              flex: 1,
              padding: '5px 0',
              fontSize: '11.5px',
              background: value === opt ? 'var(--accent)' : 'transparent',
              color: value === opt ? '#1a0d07' : 'var(--ink-2)',
              border: 'none',
              borderRadius: 'var(--r-1)',
              cursor: 'pointer',
              fontWeight: value === opt ? 600 : 400,
              transition: 'background 120ms',
            }}
          >
            {opt}
          </button>
        ))}
      </div>
      {field.hint && (
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>{field.hint}</span>
      )}
    </div>
  )
}
