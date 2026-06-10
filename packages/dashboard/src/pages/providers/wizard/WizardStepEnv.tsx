/**
 * WizardStepEnv — Step 4: extra env vars (Sprint 85 T85-FE-2 extraction).
 * Preserves: wizard-step-env, extra-env-editor, env-preset-select data-testids.
 */
import { useState } from 'react'

const ENV_PRESETS: Array<{ label: string; env: Record<string, string> }> = [
  { label: 'None', env: {} },
  { label: 'MiniMax preset', env: { ANTHROPIC_BASE_URL: 'https://api.minimax.io/anthropic' } },
  { label: 'OpenRouter preset', env: { ANTHROPIC_BASE_URL: 'https://openrouter.ai/api/v1' } },
]

interface ExtraEnvEditorProps {
  value: Record<string, string>
  onChange: (v: Record<string, string>) => void
}

function ExtraEnvEditor({ value, onChange }: ExtraEnvEditorProps) {
  const [rawJson, setRawJson] = useState(() => JSON.stringify(value, null, 2))
  const [error, setError] = useState<string | null>(null)

  const handleChange = (raw: string) => {
    setRawJson(raw)
    try {
      const parsed = JSON.parse(raw) as Record<string, string>
      setError(null)
      onChange(parsed)
    } catch {
      setError('Invalid JSON')
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}>
        Extra environment variables (JSON)
      </label>
      <textarea
        data-testid="extra-env-editor"
        value={rawJson}
        onChange={(e) => handleChange(e.target.value)}
        rows={5}
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '12px',
          background: 'var(--bg-1)',
          border: `1px solid ${error ? 'var(--err)' : 'var(--border-strong)'}`,
          borderRadius: 'var(--r-2)',
          padding: '8px 10px',
          color: 'var(--ink-0)',
          resize: 'vertical',
        }}
        placeholder='{"MY_KEY": "value"}'
      />
      {error && <span style={{ fontSize: '11px', color: 'var(--err)' }}>{error}</span>}
    </div>
  )
}

interface WizardStepEnvProps {
  extraEnv: Record<string, string>
  onEnvChange: (env: Record<string, string>) => void
}

export function WizardStepEnv({ extraEnv, onEnvChange }: WizardStepEnvProps) {
  return (
    <div
      data-testid="wizard-step-env"
      style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
    >
      <h3 style={{ margin: 0, fontSize: '13px', fontWeight: 600 }}>Extra environment variables</h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}>
          Preset library
        </label>
        <select
          data-testid="env-preset-select"
          onChange={(e) => {
            const preset = ENV_PRESETS.find((p) => p.label === e.target.value)
            if (preset) onEnvChange(preset.env)
          }}
          style={{
            padding: '7px 10px',
            fontSize: '13px',
            background: 'var(--bg-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            color: 'var(--ink-0)',
          }}
        >
          {ENV_PRESETS.map((p) => (
            <option key={p.label} value={p.label}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      <ExtraEnvEditor value={extraEnv} onChange={onEnvChange} />
    </div>
  )
}
