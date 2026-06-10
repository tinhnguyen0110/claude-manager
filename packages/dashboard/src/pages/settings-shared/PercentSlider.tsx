/**
 * PercentSlider — range slider with value display (Sprint 12).
 * Used for CLAUDE_AUTOCOMPACT_PCT_OVERRIDE (1-100) and feedbackSurveyRate (0-1).
 */
export interface PercentSliderProps {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  markers?: Array<{ value: number; label: string }>
  unit?: string
  disabled?: boolean
  'data-testid'?: string
}

export function PercentSlider({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  markers,
  unit = '%',
  disabled = false,
  'data-testid': testId,
}: PercentSliderProps) {
  const pct = ((value - min) / (max - min)) * 100

  return (
    <div data-testid={testId} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: '11.5px', color: 'var(--ink-2)' }}>
          {markers?.find((m) => Math.abs(m.value - value) < step)?.label ?? ''}
        </span>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '14px',
            fontWeight: 600,
            color: 'var(--accent)',
          }}
        >
          {value}
          {unit}
        </span>
      </div>

      <div
        style={{
          position: 'relative',
          height: '4px',
          background: 'var(--bg-4)',
          borderRadius: '2px',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: `${pct}%`,
            background: 'var(--accent)',
            borderRadius: '2px',
          }}
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{
            position: 'absolute',
            top: '-8px',
            left: 0,
            width: '100%',
            opacity: 0,
            cursor: disabled ? 'not-allowed' : 'pointer',
            height: '20px',
          }}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
        />
        {/* Thumb */}
        <div
          style={{
            position: 'absolute',
            left: `${pct}%`,
            top: '-5px',
            width: '14px',
            height: '14px',
            borderRadius: '50%',
            background: 'var(--ink-0)',
            border: '2px solid var(--accent)',
            transform: 'translateX(-7px)',
            pointerEvents: 'none',
          }}
        />
        {/* Markers */}
        {markers?.map((m) => {
          const mPct = ((m.value - min) / (max - min)) * 100
          return (
            <div
              key={m.value}
              style={{
                position: 'absolute',
                left: `${mPct}%`,
                top: '-2px',
                width: '1px',
                height: '8px',
                background: 'var(--ink-3)',
              }}
            />
          )
        })}
      </div>

      {markers && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '10px',
            color: 'var(--ink-3)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          {markers.map((m) => (
            <span key={m.value}>{m.label}</span>
          ))}
        </div>
      )}
    </div>
  )
}
