/**
 * FlagCard — single feature flag row (Sprint 62 T62-4).
 * Shows: toggle, label + beta/danger pill, mono envvar key, description, current value.
 * Handles toggle + number + text + slider + segmented field types.
 */
import type { FlagField } from './flag-config'
import { PercentSlider } from '../settings-shared/PercentSlider'

export interface FlagCardProps {
  field: FlagField
  value: string | boolean | number | undefined
  onChange: (key: string, value: string | boolean | number) => void
  onDangerousToggle?: (field: FlagField, newValue: boolean) => void
}

function resolveDisplay(value: string | boolean | number | undefined, field: FlagField): string {
  if (value === undefined || value === null || value === '') {
    return field.defaultValue !== undefined ? String(field.defaultValue) : '—'
  }
  return String(value)
}

export function FlagCard({ field, value, onChange, onDangerousToggle }: FlagCardProps) {
  const displayVal = resolveDisplay(value, field)

  // Compute boolean for toggles
  const boolVal =
    field.type === 'toggle' ? value === true || value === 'true' || value === '1' : false

  function handleToggle(checked: boolean) {
    if (field.dangerous && onDangerousToggle) {
      onDangerousToggle(field, checked)
    } else {
      onChange(field.key, field.bucket === 'env' ? (checked ? '1' : '0') : checked)
    }
  }

  return (
    <div
      data-testid={`flag-card-${field.key}`}
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: '12px',
        padding: '10px 14px',
        background: field.dangerous ? 'var(--err-soft)' : 'var(--bg-1)',
        border: `1px solid ${field.dangerous ? '#4a262a' : 'var(--border)'}`,
        borderRadius: 'var(--r-2)',
      }}
    >
      {/* Toggle (only for toggle type) */}
      {field.type === 'toggle' && (
        <label
          style={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            marginTop: '2px',
            cursor: 'pointer',
          }}
        >
          <input
            data-testid={`flag-toggle-${field.key}`}
            type="checkbox"
            checked={boolVal}
            onChange={(e) => handleToggle(e.target.checked)}
            style={{ cursor: 'pointer' }}
          />
        </label>
      )}

      {/* Content */}
      <div style={{ flex: 1, minWidth: 0 }}>
        {/* Row 1: label + pills */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            flexWrap: 'wrap',
            marginBottom: '2px',
          }}
        >
          <span
            style={{
              fontSize: '12.5px',
              fontWeight: 600,
              color: field.dangerous ? 'var(--err)' : 'var(--ink-0)',
            }}
          >
            {field.label}
          </span>
          {field.beta && (
            <span
              data-testid={`flag-beta-pill-${field.key}`}
              style={{
                padding: '1px 6px',
                fontSize: '9.5px',
                fontWeight: 700,
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-line)',
                borderRadius: '999px',
                color: 'var(--accent)',
                textTransform: 'uppercase',
                letterSpacing: '.04em',
              }}
            >
              beta
            </span>
          )}
          {field.dangerous && (
            <span
              data-testid={`flag-danger-pill-${field.key}`}
              style={{
                padding: '1px 6px',
                fontSize: '9.5px',
                fontWeight: 700,
                background: 'var(--err-soft)',
                border: '1px solid #4a262a',
                borderRadius: '999px',
                color: 'var(--err)',
                textTransform: 'uppercase',
                letterSpacing: '.04em',
              }}
            >
              dangerous
            </span>
          )}
        </div>

        {/* Row 2: mono key */}
        <code
          data-testid={`flag-key-${field.key}`}
          style={{
            display: 'block',
            fontSize: '10.5px',
            fontFamily: 'var(--font-mono)',
            color: 'var(--ink-3)',
            marginBottom: '3px',
          }}
        >
          {field.key}
        </code>

        {/* Row 3: description */}
        <p
          style={{
            margin: 0,
            fontSize: '11.5px',
            color: 'var(--ink-2)',
            lineHeight: 1.4,
          }}
        >
          {field.desc}
        </p>

        {/* Row 4: value indicator + non-toggle inputs */}
        {field.type === 'number' && (
          <div style={{ marginTop: '6px' }}>
            <input
              data-testid={`flag-number-${field.key}`}
              type="number"
              value={typeof value === 'number' ? value : Number(value) || ''}
              min={field.range?.[0]}
              max={field.range?.[1]}
              onChange={(e) => onChange(field.key, Number(e.target.value))}
              style={{
                padding: '4px 8px',
                fontSize: '12px',
                fontFamily: 'var(--font-mono)',
                background: 'var(--bg-2)',
                border: '1px solid var(--border-strong)',
                borderRadius: 'var(--r-2)',
                color: 'var(--ink-0)',
                width: '140px',
              }}
            />
            {field.hint && (
              <span style={{ fontSize: '10.5px', color: 'var(--ink-3)', marginLeft: '6px' }}>
                {field.hint}
              </span>
            )}
          </div>
        )}

        {field.type === 'text' && (
          <div style={{ marginTop: '6px' }}>
            <input
              data-testid={`flag-text-${field.key}`}
              type="text"
              value={typeof value === 'string' ? value : ''}
              onChange={(e) => onChange(field.key, e.target.value)}
              placeholder={field.hint ?? ''}
              style={{
                padding: '4px 8px',
                fontSize: '12px',
                fontFamily: 'var(--font-mono)',
                background: 'var(--bg-2)',
                border: '1px solid var(--border-strong)',
                borderRadius: 'var(--r-2)',
                color: 'var(--ink-0)',
                width: '100%',
                maxWidth: '300px',
                boxSizing: 'border-box',
              }}
            />
          </div>
        )}

        {field.type === 'slider' && (
          <div style={{ marginTop: '8px' }}>
            <PercentSlider
              value={
                value !== undefined && value !== ''
                  ? Number(value)
                  : Number(field.defaultValue ?? field.sliderMin ?? 0)
              }
              min={field.sliderMin ?? 0}
              max={field.sliderMax ?? 100}
              step={field.sliderStep ?? 1}
              unit={field.sliderUnit ?? '%'}
              markers={field.sliderMarkers ?? []}
              onChange={(v) => onChange(field.key, v)}
              data-testid={`flag-slider-${field.key}`}
            />
          </div>
        )}

        {(field.type === 'segmented' || field.type === 'radio') && field.options && (
          <div
            data-testid={`flag-segmented-${field.key}`}
            role="group"
            aria-label={field.label}
            style={{ display: 'flex', gap: '2px', marginTop: '6px' }}
          >
            {field.options.map((opt) => (
              <button
                key={opt}
                data-testid={`flag-opt-${field.key}-${opt}`}
                onClick={() => onChange(field.key, opt)}
                style={{
                  padding: '3px 10px',
                  fontSize: '11.5px',
                  fontFamily: 'var(--font-mono)',
                  background: displayVal === opt ? 'var(--accent)' : 'var(--bg-3)',
                  color: displayVal === opt ? '#1a0d07' : 'var(--ink-2)',
                  border: `1px solid ${displayVal === opt ? 'var(--accent-deep)' : 'var(--border-strong)'}`,
                  borderRadius: 'var(--r-2)',
                  cursor: 'pointer',
                  fontWeight: displayVal === opt ? 600 : 400,
                }}
              >
                {opt}
              </button>
            ))}
          </div>
        )}

        {/* Current value indicator for toggle (show ="1"|="0") */}
        {field.type === 'toggle' && (
          <span
            data-testid={`flag-value-${field.key}`}
            style={{
              marginTop: '4px',
              display: 'inline-block',
              fontSize: '10px',
              fontFamily: 'var(--font-mono)',
              color: boolVal ? 'var(--ok)' : 'var(--ink-4)',
            }}
          >
            ={field.bucket === 'env' ? (boolVal ? '"1"' : '"0"') : boolVal ? 'true' : 'false'}
          </span>
        )}
      </div>
    </div>
  )
}
