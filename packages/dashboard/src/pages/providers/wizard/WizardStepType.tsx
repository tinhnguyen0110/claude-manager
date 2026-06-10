/**
 * WizardStepType — Step 1: provider type selection (Sprint 85 T85-FE-2 extraction).
 * Preserves: wizard-step-type, provider-type-{type} data-testids.
 */
import type { components } from '@ccm/contracts/generated/api-types'
type ProviderType = components['schemas']['ProviderType']

const PROVIDER_CARDS: Array<{ type: ProviderType; label: string; desc: string }> = [
  {
    type: 'anthropic',
    label: 'Anthropic Direct',
    desc: 'api.anthropic.com — API key or Claude.ai SSO',
  },
  { type: 'bedrock', label: 'AWS Bedrock', desc: 'Amazon-managed Claude via Bedrock Runtime API' },
  { type: 'vertex', label: 'Google Vertex AI', desc: 'GCP-managed Claude via Vertex AI endpoints' },
  {
    type: 'foundry',
    label: 'Custom / Foundry',
    desc: 'Any Anthropic-compatible endpoint with custom base URL',
  },
  { type: 'custom', label: 'Custom Proxy', desc: 'Self-hosted gateway with custom auth header' },
]

interface WizardStepTypeProps {
  value: ProviderType
  onSelect: (t: ProviderType) => void
}

export function WizardStepType({ value, onSelect }: WizardStepTypeProps) {
  return (
    <div
      data-testid="wizard-step-type"
      style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
    >
      <h3 style={{ margin: 0, fontSize: '13px', fontWeight: 600 }}>Which provider?</h3>
      {PROVIDER_CARDS.map((card) => (
        <label
          key={card.type}
          data-testid={`provider-type-${card.type}`}
          style={{
            display: 'flex',
            gap: '10px',
            padding: '12px 14px',
            cursor: 'pointer',
            background: value === card.type ? 'var(--bg-3)' : 'var(--bg-1)',
            border: `1px solid ${value === card.type ? 'var(--accent-line, var(--border-strong))' : 'var(--border)'}`,
            borderRadius: 'var(--r-2)',
          }}
        >
          <input
            type="radio"
            name="providerType"
            value={card.type}
            checked={value === card.type}
            onChange={() => onSelect(card.type)}
            style={{ marginTop: '2px' }}
          />
          <div>
            <div style={{ fontWeight: 600, fontSize: '12.5px', color: 'var(--ink-0)' }}>
              {card.label}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--ink-2)', marginTop: '2px' }}>
              {card.desc}
            </div>
          </div>
        </label>
      ))}
    </div>
  )
}
