/**
 * ModelAliasesSection — model alias inputs + All→Model shortcut (Sprint 61 T61-2 extraction).
 */
import { ALIAS_KEYS } from './useModelSettingsForm'

export interface ModelAliasesSectionProps {
  aliases: Record<string, string>
  setAlias: (key: string, value: string) => void
  effectiveModel: string
  allToModelEnabled: boolean
  handleAllToModel: () => void
}

export function ModelAliasesSection({
  aliases,
  setAlias,
  effectiveModel,
  allToModelEnabled,
  handleAllToModel,
}: ModelAliasesSectionProps) {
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
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0, fontSize: '13px', fontWeight: 600 }}>Model aliases</h2>
        <button
          data-testid="all-to-model-shortcut"
          onClick={handleAllToModel}
          disabled={!allToModelEnabled}
          title={
            allToModelEnabled
              ? `Set all 4 aliases to ${effectiveModel}`
              : 'Set a default model first'
          }
          style={{
            padding: '4px 12px',
            fontSize: '11.5px',
            background: allToModelEnabled ? 'var(--bg-3)' : 'var(--bg-1)',
            color: allToModelEnabled ? 'var(--ink-1)' : 'var(--ink-3)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            cursor: allToModelEnabled ? 'pointer' : 'not-allowed',
          }}
        >
          All → {effectiveModel || '(no model selected)'}
        </button>
      </div>
      <p style={{ margin: 0, fontSize: '11.5px', color: 'var(--ink-3)' }}>
        Override which model is used for each alias in Claude Code.
      </p>

      {ALIAS_KEYS.map(({ key, label, testId }) => (
        <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label
            style={{
              fontSize: '11.5px',
              fontWeight: 500,
              color: 'var(--ink-2)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {label}
          </label>
          <input
            data-testid={testId}
            type="text"
            value={aliases[key] ?? ''}
            onChange={(e) => setAlias(key, e.target.value)}
            placeholder="Leave blank to use default"
            style={{
              padding: '7px 10px',
              fontSize: '13px',
              fontFamily: 'var(--font-mono)',
              background: 'var(--bg-1)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              color: 'var(--ink-0)',
            }}
          />
        </div>
      ))}
    </div>
  )
}
