/**
 * provider-format.ts — type→color mapping + helpers (Sprint 66 T66-2 extraction).
 */
import type { ProviderProfile } from '../../api/client'

// ─── Type color mapping ───────────────────────────────────────────────────────

export const PROVIDER_TYPE_COLORS: Record<string, string> = {
  anthropic: 'var(--accent)',
  bedrock: '#f90', // AWS orange
  vertex: '#4285f4', // GCP blue
  foundry: '#7c3aed', // purple
  custom: 'var(--ink-2)',
}

export function getProviderTypeColor(type: string): string {
  return PROVIDER_TYPE_COLORS[type] ?? 'var(--ink-3)'
}

// ─── Env preview ──────────────────────────────────────────────────────────────

/** Sprint 50B: derive what the activate flow will write to settings.json[env].
 *  Sprint 50D: authValue is plain text — preview shows last-4 mask only. */
export function previewEnv(p: ProviderProfile): Record<string, string> {
  const env: Record<string, string> = {}
  const auth = p.authValue ?? ''
  const masked = auth.length > 4 ? `***${auth.slice(-4)}` : auth.length > 0 ? '***' : ''
  switch (p.providerType) {
    case 'anthropic':
      if (masked) env['ANTHROPIC_API_KEY'] = masked
      if (p.baseUrl) env['ANTHROPIC_BASE_URL'] = p.baseUrl
      break
    case 'bedrock':
      if (masked) env['AWS_BEARER_TOKEN_BEDROCK'] = masked
      break
    case 'vertex':
      if (masked) env['ANTHROPIC_API_KEY'] = masked
      if (p.baseUrl) env['ANTHROPIC_BASE_URL'] = p.baseUrl
      break
    case 'custom':
      if (masked) env['ANTHROPIC_AUTH_TOKEN'] = masked
      if (p.baseUrl) env['ANTHROPIC_BASE_URL'] = p.baseUrl
      break
    default:
      if (masked) env['ANTHROPIC_API_KEY'] = masked
  }
  const mm = p.modelMappings ?? {}
  if (mm['haiku']) env['ANTHROPIC_DEFAULT_HAIKU_MODEL'] = mm['haiku']
  if (mm['sonnet']) env['ANTHROPIC_DEFAULT_SONNET_MODEL'] = mm['sonnet']
  if (mm['opus']) env['ANTHROPIC_DEFAULT_OPUS_MODEL'] = mm['opus']
  return env
}

// ─── Time formatting ──────────────────────────────────────────────────────────

export function formatTime(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// ─── Sort helpers ─────────────────────────────────────────────────────────────

export type SortField = 'name' | 'type' | 'active' | 'scope'

export function sortProfiles(profiles: ProviderProfile[], sort: SortField): ProviderProfile[] {
  return [...profiles].sort((a, b) => {
    switch (sort) {
      case 'name':
        return a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
      case 'type':
        return a.providerType.localeCompare(b.providerType) || a.name.localeCompare(b.name)
      case 'active':
        return (b.isActive ? 1 : 0) - (a.isActive ? 1 : 0) || a.name.localeCompare(b.name)
      case 'scope':
        return a.scope.localeCompare(b.scope) || a.name.localeCompare(b.name)
      default:
        return 0
    }
  })
}
