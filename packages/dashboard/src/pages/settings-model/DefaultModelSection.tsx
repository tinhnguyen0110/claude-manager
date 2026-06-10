/**
 * DefaultModelSection — default model + custom + advisor (Sprint 61 T61-2 extraction).
 */
import { PRESET_MODELS } from './useModelSettingsForm'

export interface DefaultModelSectionProps {
  selectedModel: string
  setSelectedModel: (v: string) => void
  customModelId: string
  setCustomModelId: (v: string) => void
  advisorModel: string
  setAdvisorModel: (v: string) => void
}

const inputStyle: React.CSSProperties = {
  padding: '7px 10px',
  fontSize: '13px',
  fontFamily: 'var(--font-mono)',
  background: 'var(--bg-1)',
  border: '1px solid var(--border-strong)',
  borderRadius: 'var(--r-2)',
  color: 'var(--ink-0)',
}

export function DefaultModelSection({
  selectedModel,
  setSelectedModel,
  customModelId,
  setCustomModelId,
  advisorModel,
  setAdvisorModel,
}: DefaultModelSectionProps) {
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
        gap: '12px',
      }}
    >
      <h2 style={{ margin: 0, fontSize: '13px', fontWeight: 600 }}>Default model</h2>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <label
          htmlFor="model-select"
          style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
        >
          Model
        </label>
        <select
          id="model-select"
          data-testid="model-select"
          value={selectedModel}
          onChange={(e) => setSelectedModel(e.target.value)}
          style={{
            padding: '8px 10px',
            fontSize: '13px',
            background: 'var(--bg-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            color: 'var(--ink-0)',
          }}
        >
          {PRESET_MODELS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      {selectedModel === 'custom' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label
            htmlFor="custom-model-id-input"
            style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
          >
            Custom model ID
          </label>
          <input
            id="custom-model-id-input"
            data-testid="custom-model-id-input"
            type="text"
            value={customModelId}
            onChange={(e) => setCustomModelId(e.target.value)}
            placeholder="e.g. claude-custom-model-20250101"
            style={inputStyle}
          />
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <label
          htmlFor="advisor-model-input"
          style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
        >
          Advisor model (advisorModel)
        </label>
        <input
          id="advisor-model-input"
          data-testid="advisor-model-input"
          type="text"
          value={advisorModel}
          onChange={(e) => setAdvisorModel(e.target.value)}
          placeholder="e.g. claude-opus-4-7"
          style={inputStyle}
        />
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
          Used by the advisor reviewer agent (e.g. when debugging complex issues)
        </span>
      </div>
    </div>
  )
}
