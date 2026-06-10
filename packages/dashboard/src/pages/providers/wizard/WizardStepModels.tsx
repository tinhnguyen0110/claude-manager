/**
 * WizardStepModels — Step 3: model alias mapping (Sprint 85 T85-FE-2 extraction).
 * Preserves: wizard-step-models, model-mapping-{alias} data-testids.
 */
import type { components } from '@ccm/contracts/generated/api-types'
import { DEFAULT_MODEL_MAPPINGS } from '../buildEnvPreview'
type ProviderType = components['schemas']['ProviderType']

interface WizardStepModelsProps {
  providerType: ProviderType
  modelMappings: Record<string, string>
  onMappingChange: (alias: 'sonnet' | 'opus' | 'haiku', value: string) => void
}

export function WizardStepModels({
  providerType,
  modelMappings,
  onMappingChange,
}: WizardStepModelsProps) {
  return (
    <div
      data-testid="wizard-step-models"
      style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
    >
      <h3 style={{ margin: '0 0 4px', fontSize: '13px', fontWeight: 600 }}>Model mapping</h3>
      <p style={{ margin: 0, fontSize: '12px', color: 'var(--ink-2)' }}>
        Map CCM's model aliases to provider-specific model IDs.
      </p>
      {(['sonnet', 'opus', 'haiku'] as const).map((alias) => (
        <div
          key={alias}
          style={{
            display: 'grid',
            gridTemplateColumns: '80px 1fr',
            gap: '10px',
            alignItems: 'center',
          }}
        >
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--ink-2)' }}>
            {alias}
          </span>
          <input
            data-testid={`model-mapping-${alias}`}
            type="text"
            value={modelMappings[alias] ?? ''}
            onChange={(e) => onMappingChange(alias, e.target.value)}
            placeholder={
              (DEFAULT_MODEL_MAPPINGS[providerType]?.[alias] ?? '') ||
              `Provider model ID for ${alias}`
            }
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
