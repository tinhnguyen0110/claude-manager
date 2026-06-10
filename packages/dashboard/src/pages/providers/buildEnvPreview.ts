/**
 * buildEnvPreview — pure function that mirrors what the server writes to settings.json["env"]
 * when a provider profile is activated (Sprint 13B T13B-3).
 *
 * Used by:
 * 1. Wizard right-rail live preview (JsonPreview)
 * 2. Activate confirmation message ("will replace X with Y")
 *
 * Keep this a pure function — no side effects, no API calls.
 * Test directly with plain objects.
 */
import type { components } from '@ccm/contracts/generated/api-types'
type ProviderType = components['schemas']['ProviderType']
type AuthType = components['schemas']['AuthType']

export interface WizardState {
  providerType: ProviderType
  baseUrl: string
  authType: AuthType
  /** Plain-text credential — stays empty when editing (server preserves existing encrypted value) */
  authValue: string
  modelMappings: { sonnet: string; opus: string; haiku: string }
  extraEnv: Record<string, string>
  /** Custom provider only: name of the auth header */
  authHeaderName: string
  name: string
  scope: 'global' | 'project'
}

export function buildEnvPreview(state: WizardState): Record<string, string> {
  const env: Record<string, string> = {}

  // Provider-type-specific env vars
  switch (state.providerType) {
    case 'anthropic':
      if (state.authType === 'api_key' && state.authValue) env['ANTHROPIC_API_KEY'] = '***' // never include raw value in preview
      if (state.authType === 'bearer' && state.authValue) env['ANTHROPIC_AUTH_TOKEN'] = '***'
      if (state.baseUrl) env['ANTHROPIC_BASE_URL'] = state.baseUrl
      break

    case 'bedrock':
      if (state.authValue) env['AWS_BEARER_TOKEN_BEDROCK'] = '***'
      if (state.baseUrl) env['AWS_REGION'] = state.baseUrl // baseUrl used for region in bedrock
      env['CLAUDE_CODE_USE_BEDROCK'] = '1'
      break

    case 'vertex':
      if (state.baseUrl) env['GOOGLE_APPLICATION_CREDENTIALS'] = state.baseUrl
      env['CLAUDE_CODE_USE_VERTEX'] = '1'
      break

    case 'foundry':
      if (state.baseUrl) env['ANTHROPIC_BASE_URL'] = state.baseUrl
      if (state.authValue) env['ANTHROPIC_AUTH_TOKEN'] = '***'
      break

    case 'custom':
      if (state.baseUrl) env['ANTHROPIC_BASE_URL'] = state.baseUrl
      if (state.authValue && state.authHeaderName) {
        env['ANTHROPIC_CUSTOM_HEADERS'] = `${state.authHeaderName}=***`
      }
      break
  }

  // Model mappings → ANTHROPIC_MODEL and friends
  if (state.modelMappings.sonnet) env['ANTHROPIC_DEFAULT_SONNET_MODEL'] = state.modelMappings.sonnet
  if (state.modelMappings.opus) env['ANTHROPIC_DEFAULT_OPUS_MODEL'] = state.modelMappings.opus
  if (state.modelMappings.haiku) env['ANTHROPIC_DEFAULT_HAIKU_MODEL'] = state.modelMappings.haiku

  // Extra env (free-form)
  for (const [k, v] of Object.entries(state.extraEnv)) {
    if (k.trim()) env[k.trim()] = v
  }

  return env
}

// ─── Default model mappings per provider ──────────────────────────────────────

export const DEFAULT_MODEL_MAPPINGS: Record<
  ProviderType,
  { sonnet: string; opus: string; haiku: string }
> = {
  anthropic: {
    sonnet: 'claude-sonnet-4-6',
    opus: 'claude-opus-4-7',
    haiku: 'claude-haiku-4-5-20251001',
  },
  bedrock: {
    sonnet: 'anthropic.claude-sonnet-4-5-v1:0',
    opus: 'anthropic.claude-opus-4-1-v1:0',
    haiku: 'anthropic.claude-haiku-4-5-v1:0',
  },
  vertex: {
    sonnet: 'claude-sonnet-4-5@20241022',
    opus: 'claude-opus-4-1@20241022',
    haiku: 'claude-haiku-4-5@20241022',
  },
  foundry: { sonnet: '', opus: '', haiku: '' },
  custom: { sonnet: '', opus: '', haiku: '' },
}

export const DEFAULT_AUTH_TYPE: Record<ProviderType, AuthType> = {
  anthropic: 'api_key',
  bedrock: 'aws',
  vertex: 'gcp',
  foundry: 'bearer',
  custom: 'bearer',
}

export const EMPTY_WIZARD_STATE: WizardState = {
  providerType: 'anthropic',
  baseUrl: '',
  authType: 'api_key',
  authValue: '',
  modelMappings: { ...DEFAULT_MODEL_MAPPINGS.anthropic },
  extraEnv: {},
  authHeaderName: 'Authorization',
  name: '',
  scope: 'global',
}
