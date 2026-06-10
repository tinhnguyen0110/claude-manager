/**
 * AvailableModelsSection — available models checklist (Sprint 61 T61-2 extraction).
 */
import { BUILTIN_MODELS } from './useModelSettingsForm'

export interface AvailableModelsSectionProps {
  availableModels: string[]
  toggleAvailableModel: (m: string) => void
}

export function AvailableModelsSection({
  availableModels,
  toggleAvailableModel,
}: AvailableModelsSectionProps) {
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
        gap: '10px',
      }}
    >
      <h2 style={{ margin: 0, fontSize: '13px', fontWeight: 600 }}>Available models checklist</h2>
      <p style={{ margin: 0, fontSize: '11.5px', color: 'var(--ink-3)' }}>
        Limit which models Claude Code can use.
      </p>
      <div
        data-testid="available-models-list"
        style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}
      >
        {BUILTIN_MODELS.map((m) => (
          <label
            key={m}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              cursor: 'pointer',
              padding: '5px 8px',
              borderRadius: 'var(--r-1)',
            }}
          >
            <input
              type="checkbox"
              data-testid={`model-checkbox-${m}`}
              checked={availableModels.includes(m)}
              onChange={() => toggleAvailableModel(m)}
            />
            <span
              style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--ink-1)' }}
            >
              {m}
            </span>
          </label>
        ))}
      </div>
    </div>
  )
}
