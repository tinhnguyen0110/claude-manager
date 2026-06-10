/**
 * FlagNumberRow — number input field renderer extracted from SettingsFeatureFlags (Sprint 84 T84-FE-2).
 * Preserves: flag-{key.toLowerCase()} data-testid.
 */
import type { FlagField } from './flag-config'

export interface FlagNumberRowProps {
  field: FlagField
  value: unknown
  error: string | null
  onChange: (field: FlagField, value: string) => void
}

export function FlagNumberRow({ field, value, error, onChange }: FlagNumberRowProps) {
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
        type="number"
        aria-label={field.label ?? field.key}
        value={String(value)}
        onChange={(e) => onChange(field, e.target.value)}
        min={field.range?.[0]}
        max={field.range?.[1]}
        style={{
          padding: '6px 10px',
          fontSize: '13px',
          fontFamily: 'var(--font-mono)',
          background: 'var(--bg-1)',
          border: `1px solid ${error ? 'var(--err)' : 'var(--border-strong)'}`,
          borderRadius: 'var(--r-2)',
          color: 'var(--ink-0)',
        }}
      />
      {field.hint && (
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>{field.hint}</span>
      )}
      {error && <span style={{ fontSize: '11px', color: 'var(--err)' }}>{error}</span>}
    </div>
  )
}
