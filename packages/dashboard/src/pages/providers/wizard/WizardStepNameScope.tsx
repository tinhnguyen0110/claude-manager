/**
 * WizardStepNameScope — Step 5: profile name + scope (Sprint 85 T85-FE-2 extraction).
 * Preserves: wizard-step-save, profile-name-input, scope-global, scope-project data-testids.
 */
import type { components } from '@ccm/contracts/generated/api-types'
type ProviderType = components['schemas']['ProviderType']
type ProviderScope = 'global' | 'project'

interface WizardStepNameScopeProps {
  name: string
  scope: ProviderScope
  providerType: ProviderType
  onNameChange: (v: string) => void
  onScopeChange: (s: ProviderScope) => void
}

export function WizardStepNameScope({
  name,
  scope,
  providerType,
  onNameChange,
  onScopeChange,
}: WizardStepNameScopeProps) {
  return (
    <div
      data-testid="wizard-step-save"
      style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
    >
      <h3 style={{ margin: 0, fontSize: '13px', fontWeight: 600 }}>Name & scope</h3>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}>
          Profile name
        </label>
        <input
          data-testid="profile-name-input"
          type="text"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder={`${providerType}-profile`}
          style={{
            padding: '8px 10px',
            fontSize: '13px',
            fontFamily: 'var(--font-mono)',
            background: 'var(--bg-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            color: 'var(--ink-0)',
          }}
        />
      </div>

      <div>
        <label
          style={{
            display: 'block',
            fontSize: '11.5px',
            fontWeight: 500,
            color: 'var(--ink-2)',
            marginBottom: '6px',
          }}
        >
          Scope
        </label>
        <div
          style={{
            display: 'flex',
            gap: '2px',
            background: 'var(--bg-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            padding: '2px',
          }}
        >
          {(['global', 'project'] as const).map((s) => (
            <button
              key={s}
              aria-pressed={scope === s}
              onClick={() => onScopeChange(s)}
              data-testid={`scope-${s}`}
              style={{
                flex: 1,
                padding: '5px 0',
                fontSize: '12px',
                background: scope === s ? 'var(--accent)' : 'transparent',
                color: scope === s ? '#1a0d07' : 'var(--ink-2)',
                border: 'none',
                borderRadius: 'var(--r-1)',
                cursor: 'pointer',
                fontWeight: scope === s ? 600 : 400,
              }}
            >
              {s === 'global' ? 'Global (~/.claude)' : 'Project (.claude/)'}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
