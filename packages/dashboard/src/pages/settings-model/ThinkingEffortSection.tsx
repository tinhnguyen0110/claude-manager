/**
 * ThinkingEffortSection — effort level + thinking/fast toggles (Sprint 61 T61-2 extraction).
 */
import { EFFORT_LEVELS, type EffortLevel } from './useModelSettingsForm'

export interface ThinkingEffortSectionProps {
  effortLevel: EffortLevel
  setEffortLevel: (v: EffortLevel) => void
  alwaysThinkingEnabled: boolean
  setAlwaysThinkingEnabled: (fn: (v: boolean) => boolean) => void
  fastMode: boolean
  setFastMode: (fn: (v: boolean) => boolean) => void
}

function ToggleSwitch({
  value,
  onChange,
  testId,
  label,
  hint,
}: {
  value: boolean
  onChange: () => void
  testId: string
  label: string
  hint: string
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
      }}
    >
      <div>
        <div style={{ fontSize: '12.5px', fontWeight: 500, color: 'var(--ink-0)' }}>{label}</div>
        <div style={{ fontSize: '11px', color: 'var(--ink-3)', marginTop: '2px' }}>{hint}</div>
      </div>
      <button
        data-testid={testId}
        role="switch"
        aria-checked={value}
        aria-label={label}
        onClick={onChange}
        style={{
          width: '36px',
          height: '20px',
          borderRadius: '999px',
          background: value ? 'var(--ok)' : 'var(--bg-4)',
          border: 'none',
          cursor: 'pointer',
          position: 'relative',
          flexShrink: 0,
          padding: 0,
          transition: 'background 200ms',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: '3px',
            left: value ? '18px' : '3px',
            width: '14px',
            height: '14px',
            borderRadius: '50%',
            background: '#fff',
            transition: 'left 200ms',
            display: 'block',
          }}
        />
      </button>
    </div>
  )
}

export function ThinkingEffortSection({
  effortLevel,
  setEffortLevel,
  alwaysThinkingEnabled,
  setAlwaysThinkingEnabled,
  fastMode,
  setFastMode,
}: ThinkingEffortSectionProps) {
  return (
    <div
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        padding: '16px',
        marginBottom: '14px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
      }}
    >
      <h2 style={{ margin: 0, fontSize: '13px', fontWeight: 600 }}>Thinking & effort</h2>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}>
          Effort level
        </label>
        <div
          data-testid="effort-level-segmented"
          role="group"
          aria-label="Effort level"
          style={{
            display: 'flex',
            gap: '2px',
            background: 'var(--bg-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            padding: '2px',
          }}
        >
          {EFFORT_LEVELS.map((lvl) => (
            <button
              key={lvl}
              data-testid={`effort-${lvl}`}
              aria-pressed={effortLevel === lvl}
              onClick={() => setEffortLevel(lvl)}
              style={{
                flex: 1,
                padding: '5px 0',
                fontSize: '11.5px',
                background: effortLevel === lvl ? 'var(--accent)' : 'transparent',
                color: effortLevel === lvl ? '#1a0d07' : 'var(--ink-2)',
                border: 'none',
                borderRadius: 'var(--r-1)',
                cursor: 'pointer',
                fontWeight: effortLevel === lvl ? 600 : 400,
                transition: 'background 120ms',
              }}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>

      <ToggleSwitch
        value={alwaysThinkingEnabled}
        onChange={() => setAlwaysThinkingEnabled((v) => !v)}
        testId="always-thinking-toggle"
        label="Always thinking enabled"
        hint="Extended thinking on every request"
      />
      <ToggleSwitch
        value={fastMode}
        onChange={() => setFastMode((v) => !v)}
        testId="fast-mode-toggle"
        label="Fast mode"
        hint="Prefers speed over thoroughness"
      />
    </div>
  )
}
