/**
 * LogLevelToggle — log level segmented control (Sprint 60 T60-2 extraction).
 */

export interface LogLevelToggleProps {
  value: 'minimal' | 'standard' | 'full'
  onChange: (v: 'minimal' | 'standard' | 'full') => void
}

export function LogLevelToggle({ value, onChange }: LogLevelToggleProps) {
  const options: Array<'minimal' | 'standard' | 'full'> = ['minimal', 'standard', 'full']
  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}
      data-testid="cfg-log-level"
    >
      <span style={{ fontSize: '11.5px', color: 'var(--ink-2)' }}>Log level</span>
      <div role="radiogroup" aria-label="Log level" style={{ display: 'flex', gap: '6px' }}>
        {options.map((opt) => {
          const active = opt === value
          return (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={active}
              data-testid={`cfg-log-level-${opt}`}
              onClick={() => {
                if (!active) onChange(opt)
              }}
              style={{
                padding: '5px 12px',
                fontSize: '11.5px',
                fontFamily: 'var(--font-mono)',
                background: active ? 'var(--accent-soft)' : 'var(--bg-3)',
                color: active ? 'var(--accent)' : 'var(--ink-2)',
                border: `1px solid ${active ? 'var(--accent-line)' : 'var(--border-strong)'}`,
                borderRadius: 'var(--r-2)',
                cursor: 'pointer',
              }}
            >
              {opt}
            </button>
          )
        })}
      </div>
      <span style={{ fontSize: '11px', color: 'var(--ink-3)' }}>
        minimal = SessionStart/End only · standard = + tool calls · full = + prompts
      </span>
    </div>
  )
}
