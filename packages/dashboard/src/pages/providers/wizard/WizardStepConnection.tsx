/**
 * WizardStepConnection — Step 2: auth + endpoint config (Sprint 85 T85-FE-2 extraction).
 * Preserves: wizard-step-connection, auth-value-input, base-url-input, auth-header-name-input data-testids.
 */
import type { components } from '@ccm/contracts/generated/api-types'
import type { ProviderProfile } from '../../../api/client'
import { MaskedField } from '../../settings-shared/MaskedField'
type ProviderType = components['schemas']['ProviderType']
type AuthType = components['schemas']['AuthType']

interface WizardStepConnectionProps {
  providerType: ProviderType
  authType: AuthType
  authValue: string
  baseUrl: string
  authHeaderName: string
  editProfile: ProviderProfile | null
  onAuthTypeChange: (t: AuthType) => void
  onAuthValueChange: (v: string) => void
  onBaseUrlChange: (v: string) => void
  onAuthHeaderNameChange: (v: string) => void
}

const inputStyle = {
  padding: '7px 10px',
  fontSize: '13px',
  fontFamily: 'var(--font-mono)',
  background: 'var(--bg-1)',
  border: '1px solid var(--border-strong)',
  borderRadius: 'var(--r-2)',
  color: 'var(--ink-0)',
} as const

const labelStyle = {
  fontSize: '11.5px',
  fontWeight: 500 as const,
  color: 'var(--ink-2)',
} as const

export function WizardStepConnection({
  providerType,
  authType,
  authValue,
  baseUrl,
  authHeaderName,
  editProfile,
  onAuthTypeChange,
  onAuthValueChange,
  onBaseUrlChange,
  onAuthHeaderNameChange,
}: WizardStepConnectionProps) {
  return (
    <div
      data-testid="wizard-step-connection"
      style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
    >
      <h3 style={{ margin: 0, fontSize: '13px', fontWeight: 600 }}>Connection details</h3>

      {providerType === 'anthropic' && (
        <>
          <div>
            <label style={{ display: 'block', ...labelStyle, marginBottom: '6px' }}>
              Auth type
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
              {(['api_key', 'bearer'] as AuthType[]).map((at) => (
                <button
                  key={at}
                  aria-pressed={authType === at}
                  onClick={() => onAuthTypeChange(at)}
                  style={{
                    flex: 1,
                    padding: '5px 0',
                    fontSize: '12px',
                    background: authType === at ? 'var(--accent)' : 'transparent',
                    color: authType === at ? '#1a0d07' : 'var(--ink-2)',
                    border: 'none',
                    borderRadius: 'var(--r-1)',
                    cursor: 'pointer',
                    fontWeight: authType === at ? 600 : 400,
                  }}
                >
                  {at === 'api_key' ? 'API key' : 'Bearer token'}
                </button>
              ))}
            </div>
          </div>
          <MaskedField
            label={
              authType === 'api_key'
                ? 'API Key (ANTHROPIC_API_KEY)'
                : 'Auth Token (ANTHROPIC_AUTH_TOKEN)'
            }
            value={authValue}
            onChange={onAuthValueChange}
            placeholder={editProfile?.authValue ?? 'sk-ant-api03-...'}
            {...(editProfile != null
              ? { hint: 'Current value pre-filled — edit to update or leave as is' }
              : {})}
            data-testid="auth-value-input"
          />
        </>
      )}

      {providerType === 'bedrock' && (
        <>
          <MaskedField
            label="AWS Bearer Token (AWS_BEARER_TOKEN_BEDROCK)"
            value={authValue}
            onChange={onAuthValueChange}
            placeholder={editProfile?.authValue ?? 'AWS bearer token'}
            data-testid="auth-value-input"
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <label style={labelStyle}>AWS Region (AWS_REGION)</label>
            <input
              data-testid="base-url-input"
              type="text"
              value={baseUrl}
              onChange={(e) => onBaseUrlChange(e.target.value)}
              placeholder="us-east-1"
              style={inputStyle}
            />
          </div>
        </>
      )}

      {providerType === 'vertex' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={labelStyle}>GCP Credentials Path (GOOGLE_APPLICATION_CREDENTIALS)</label>
          <input
            data-testid="base-url-input"
            type="text"
            value={baseUrl}
            onChange={(e) => onBaseUrlChange(e.target.value)}
            placeholder="/path/to/service-account.json"
            style={inputStyle}
          />
        </div>
      )}

      {(providerType === 'foundry' || providerType === 'custom') && (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <label style={labelStyle}>Base URL (ANTHROPIC_BASE_URL)</label>
            <input
              data-testid="base-url-input"
              type="url"
              value={baseUrl}
              onChange={(e) => onBaseUrlChange(e.target.value)}
              placeholder="https://your-endpoint.example.com"
              style={inputStyle}
            />
          </div>
          {providerType === 'custom' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={labelStyle}>Auth header name</label>
              <input
                data-testid="auth-header-name-input"
                type="text"
                value={authHeaderName}
                onChange={(e) => onAuthHeaderNameChange(e.target.value)}
                placeholder="Authorization"
                style={inputStyle}
              />
            </div>
          )}
          <MaskedField
            label={providerType === 'custom' ? 'Auth value' : 'Auth Token (ANTHROPIC_AUTH_TOKEN)'}
            value={authValue}
            onChange={onAuthValueChange}
            placeholder={editProfile?.authValue ?? 'Bearer token or API key'}
            data-testid="auth-value-input"
          />
        </>
      )}
    </div>
  )
}
