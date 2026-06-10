/**
 * FlagTextRow — text input field renderer extracted from SettingsFeatureFlags (Sprint 84 T84-FE-2).
 * Preserves: flag-{key.toLowerCase()} data-testid.
 */
import type { FlagField } from './flag-config'

export interface FlagTextRowProps {
  field: FlagField
  value: unknown
  onChange: (field: FlagField, value: string) => void
}

export function FlagTextRow({ field, value, onChange }: FlagTextRowProps) {
  return (
    <div
      data-testid={`flag-${field.key.toLowerCase()}`}
      style={{
        padding: '10px 14px',
        borderTop: '1px solid var(--border-soft)',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
      }}
    >
      <label
        style={{
          fontSize: '11.5px',
          fontWeight: 500,
          color: 'var(--ink-2)',
          fontFamily: 'var(--font-mono)',
        }}
      >
        {field.key}
      </label>
      <input
        type="text"
        aria-label={field.label ?? field.key}
        value={String(value)}
        onChange={(e) => onChange(field, e.target.value)}
        placeholder={field.hint ?? ''}
        style={{
          padding: '6px 10px',
          fontSize: '13px',
          fontFamily: 'var(--font-mono)',
          background: 'var(--bg-1)',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--r-2)',
          color: 'var(--ink-0)',
        }}
      />
      {field.hint && (
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>{field.hint}</span>
      )}
    </div>
  )
}
