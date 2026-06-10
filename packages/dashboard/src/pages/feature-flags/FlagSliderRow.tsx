/**
 * FlagSliderRow — slider field renderer extracted from SettingsFeatureFlags (Sprint 84 T84-FE-2).
 * Preserves: flag-{key.toLowerCase()} data-testid.
 */
import { PercentSlider } from '../settings-shared/PercentSlider'
import type { FlagField } from './flag-config'

export interface FlagSliderRowProps {
  field: FlagField
  value: number
  onChange: (field: FlagField, value: number) => void
}

export function FlagSliderRow({ field, value, onChange }: FlagSliderRowProps) {
  return (
    <div
      data-testid={`flag-${field.key.toLowerCase()}`}
      style={{ padding: '14px', borderTop: '1px solid var(--border-soft)' }}
    >
      <div style={{ marginBottom: '8px' }}>
        <div style={{ fontSize: '12.5px', fontWeight: 600, marginBottom: '2px' }}>
          {field.label}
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
        <div style={{ fontSize: '11.5px', color: 'var(--ink-2)' }}>{field.desc}</div>
      </div>
      <PercentSlider
        value={value}
        {...(field.sliderMin != null ? { min: field.sliderMin } : {})}
        {...(field.sliderMax != null ? { max: field.sliderMax } : {})}
        {...(field.sliderStep != null ? { step: field.sliderStep } : {})}
        {...(field.sliderMarkers != null ? { markers: field.sliderMarkers } : {})}
        {...(field.sliderUnit != null ? { unit: field.sliderUnit } : {})}
        onChange={(v) => onChange(field, v)}
        data-testid={`slider-${field.key.toLowerCase()}`}
      />
    </div>
  )
}
