/**
 * CommandEditor — type toggle + command input field (Sprint 64 T64-2).
 * Preserves existing testids: type-radio-{t}, command-input, command-error, padding-input.
 */
import { PresetsList } from './PresetsList'
import { STATUSLINE_PRESETS } from './statusline-presets'

export interface CommandEditorProps {
  configType: 'command' | 'none'
  command: string
  padding: number
  commandError: string | null
  onTypeChange: (t: 'command' | 'none') => void
  onCommandChange: (v: string) => void
  onPaddingChange: (v: number) => void
}

const labelStyle: React.CSSProperties = {
  fontSize: '11.5px',
  fontWeight: 500,
  color: 'var(--ink-2)',
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '7px 10px',
  fontSize: '13px',
  background: 'var(--bg-1)',
  border: '1px solid var(--border-strong)',
  borderRadius: 'var(--r-2)',
  color: 'var(--ink-0)',
  boxSizing: 'border-box',
}

export function CommandEditor({
  configType,
  command,
  padding,
  commandError,
  onTypeChange,
  onCommandChange,
  onPaddingChange,
}: CommandEditorProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Type radio */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={labelStyle}>Type</div>
        <div
          style={{ display: 'flex', gap: '16px' }}
          role="radiogroup"
          aria-label="Status line type"
        >
          {(['command', 'none'] as const).map((t) => (
            <label
              key={t}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer',
                fontSize: '12.5px',
                color: 'var(--ink-1)',
              }}
            >
              <input
                type="radio"
                name="statusline-type"
                data-testid={`type-radio-${t}`}
                value={t}
                checked={configType === t}
                onChange={() => onTypeChange(t)}
                style={{ accentColor: 'var(--accent)', cursor: 'pointer' }}
              />
              {t === 'command' ? 'Command' : 'None (disabled)'}
            </label>
          ))}
        </div>
      </div>

      {/* Command fields (visible when type=command) */}
      {configType === 'command' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* T64-4: Preset buttons (new Sprint 64 feature) */}
          <PresetsList currentCommand={command} onSelect={onCommandChange} />

          {/* Back-compat preset select dropdown (preserves preset-select testid from existing tests) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <label htmlFor="preset-select" style={labelStyle}>
              Quick presets
            </label>
            <select
              id="preset-select"
              data-testid="preset-select"
              defaultValue=""
              onChange={(e) => {
                const chosen = STATUSLINE_PRESETS.find((p) => p.label === e.target.value)
                if (chosen?.command) onCommandChange(chosen.command)
              }}
              style={{ ...inputStyle, cursor: 'pointer', width: 'auto' }}
            >
              <option value="" disabled>
                Select a preset…
              </option>
              {STATUSLINE_PRESETS.map((p) => (
                <option key={p.label} value={p.label}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {/* Command input */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <label htmlFor="command-input" style={labelStyle}>
              Command
            </label>
            <input
              id="command-input"
              data-testid="command-input"
              type="text"
              value={command}
              onChange={(e) => onCommandChange(e.target.value)}
              placeholder="npx -y ccstatusline@latest"
              style={{
                ...inputStyle,
                fontFamily: 'var(--font-mono)',
                border: `1px solid ${commandError ? 'var(--err)' : 'var(--border-strong)'}`,
              }}
            />
            {commandError && (
              <span data-testid="command-error" style={{ fontSize: '11px', color: 'var(--err)' }}>
                {commandError}
              </span>
            )}
            <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
              Shell command — receives project context as JSON via stdin.
            </span>
          </div>

          {/* Padding */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <label htmlFor="padding-input" style={labelStyle}>
              Padding <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(0–100)</span>
            </label>
            <input
              id="padding-input"
              data-testid="padding-input"
              type="number"
              min={0}
              max={100}
              value={padding}
              onChange={(e) => {
                const raw = parseInt(e.target.value, 10)
                onPaddingChange(isNaN(raw) ? 0 : Math.min(100, Math.max(0, raw)))
              }}
              style={{ ...inputStyle, width: '90px' }}
            />
            <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
              Right padding chars (default 0)
            </span>
          </div>
        </div>
      )}

      {/* None message */}
      {configType === 'none' && (
        <div
          data-testid="none-message"
          style={{
            padding: '12px 14px',
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-2)',
            fontSize: '12.5px',
            color: 'var(--ink-3)',
          }}
        >
          Status line is <strong style={{ color: 'var(--ink-1)' }}>disabled</strong>. No command
          will be run. The terminal status area will remain empty.
        </div>
      )}
    </div>
  )
}
