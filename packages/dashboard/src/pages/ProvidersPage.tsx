/**
 * ProvidersPage — Provider Profile list at /settings/providers (Sprint 13B T13B-2 + T13B-4).
 *
 * Features:
 * - T13B-2: List all profiles with active indicator, per-row Activate/Edit/Delete
 * - T13B-3: "Create profile" → opens ProviderWizard modal
 * - T13B-4: "Import from settings.json" → reads GET /api/settings, pre-fills wizard
 * - DangerousToggleModal for Delete (typed "DELETE")
 * - SaveBanner for activate success + delete errors
 */
import { useState, useCallback } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  client,
  CcmOfflineError,
  type ProviderProfile,
  type ProviderScope,
  type SettingsScope,
} from '../api/client'
import { qk } from '../lib/queryClient'
import { SaveBanner, type SaveBannerState } from './settings-shared/SaveBanner'
import { DangerousToggleModal } from './settings-shared/DangerousToggleModal'
import { ProviderWizard } from './providers/ProviderWizard'
import {
  EMPTY_WIZARD_STATE,
  DEFAULT_MODEL_MAPPINGS,
  DEFAULT_AUTH_TYPE,
  type WizardState,
} from './providers/buildEnvPreview'

// ─── Scope toggle (ProviderScope: global | project only) ─────────────────────

function ProviderScopeToggle({
  value,
  onChange,
}: {
  value: ProviderScope | 'all'
  onChange: (v: ProviderScope | 'all') => void
}) {
  return (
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
      {(['all', 'global', 'project'] as const).map((s) => (
        <button
          key={s}
          aria-pressed={value === s}
          onClick={() => onChange(s)}
          style={{
            padding: '4px 10px',
            fontSize: '11.5px',
            background: value === s ? 'var(--accent)' : 'transparent',
            color: value === s ? '#1a0d07' : 'var(--ink-2)',
            border: 'none',
            borderRadius: 'var(--r-1)',
            cursor: 'pointer',
            fontWeight: value === s ? 600 : 400,
            transition: 'background 120ms',
          }}
        >
          {s === 'all' ? 'All' : s === 'global' ? 'Global' : 'Project'}
        </button>
      ))}
    </div>
  )
}

// ─── Type badge ───────────────────────────────────────────────────────────────

function TypeBadge({ type }: { type: ProviderProfile['providerType'] }) {
  const colorMap = {
    anthropic: { bg: 'var(--bg-3)', border: 'var(--border)', text: 'var(--ink-1)' },
    bedrock: { bg: '#1a2a1a', border: '#2a4a2c', text: 'var(--ok)' },
    vertex: { bg: '#1a1a2a', border: '#2a2a4a', text: 'var(--info, var(--ink-2))' },
    foundry: { bg: '#2a1a2a', border: '#4a2a4a', text: 'var(--accent)' },
    custom: { bg: 'var(--bg-3)', border: 'var(--border)', text: 'var(--ink-2)' },
  } as const
  const bg = colorMap[type]?.bg ?? 'var(--bg-3)'
  const border = colorMap[type]?.border ?? 'var(--border)'
  const text = colorMap[type]?.text ?? 'var(--ink-2)'
  return (
    <span
      style={{
        padding: '1px 7px',
        fontSize: '10.5px',
        fontFamily: 'var(--font-mono)',
        background: bg,
        border: `1px solid ${border}`,
        borderRadius: '999px',
        color: text,
      }}
    >
      {type}
    </span>
  )
}

// ─── Relative time helper ─────────────────────────────────────────────────────

function relTime(ms: number): string {
  const diff = Date.now() - ms
  if (diff < 60_000) return 'just now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`
  return `${Math.floor(diff / 86_400_000)}d ago`
}

// ─── Import heuristic (T13B-4) ────────────────────────────────────────────────

function detectImportState(env: Record<string, string>, scope: ProviderScope): WizardState {
  const base = env['ANTHROPIC_BASE_URL'] ?? ''

  if (env['AWS_BEARER_TOKEN_BEDROCK'] != null) {
    return {
      ...EMPTY_WIZARD_STATE,
      providerType: 'bedrock',
      authType: 'aws',
      authValue: '', // never pre-fill credentials
      baseUrl: env['AWS_REGION'] ?? '',
      modelMappings: { ...DEFAULT_MODEL_MAPPINGS.bedrock },
      name: 'Imported - Bedrock',
      scope,
    }
  }

  if (env['GOOGLE_APPLICATION_CREDENTIALS'] != null) {
    return {
      ...EMPTY_WIZARD_STATE,
      providerType: 'vertex',
      authType: 'gcp',
      baseUrl: env['GOOGLE_APPLICATION_CREDENTIALS'],
      modelMappings: { ...DEFAULT_MODEL_MAPPINGS.vertex },
      name: 'Imported - Vertex',
      scope,
    }
  }

  if (base.includes('minimax')) {
    return {
      ...EMPTY_WIZARD_STATE,
      providerType: 'custom',
      authType: 'bearer',
      baseUrl: base,
      modelMappings: { ...DEFAULT_MODEL_MAPPINGS.custom },
      extraEnv: { ANTHROPIC_BASE_URL: base },
      name: 'Imported - MiniMax',
      scope,
    }
  }

  if (base.includes('openrouter')) {
    return {
      ...EMPTY_WIZARD_STATE,
      providerType: 'custom',
      authType: 'bearer',
      baseUrl: base,
      modelMappings: { ...DEFAULT_MODEL_MAPPINGS.custom },
      extraEnv: { ANTHROPIC_BASE_URL: base },
      name: 'Imported - OpenRouter',
      scope,
    }
  }

  // Default: Anthropic Direct
  return {
    ...EMPTY_WIZARD_STATE,
    providerType: 'anthropic',
    authType: 'api_key',
    baseUrl: base,
    modelMappings: { ...DEFAULT_MODEL_MAPPINGS.anthropic },
    name: 'Imported - Anthropic',
    scope,
  }
}

// ─── Main page ────────────────────────────────────────────────────────────────

export function ProvidersPage() {
  const qc = useQueryClient()
  const [scopeFilter, setScopeFilter] = useState<ProviderScope | 'all'>('all')
  const [banner, setBanner] = useState<SaveBannerState | null>(null)
  const [wizardOpen, setWizardOpen] = useState(false)
  const [editProfile, setEditProfile] = useState<ProviderProfile | null>(null)
  const [importState, setImportState] = useState<WizardState | undefined>(undefined)
  const [importInitialStep, setImportInitialStep] = useState(0)
  const [deleteTarget, setDeleteTarget] = useState<ProviderProfile | null>(null)

  // List query
  const { data, isLoading, error } = useQuery({
    queryKey: qk.providers.list(scopeFilter === 'all' ? undefined : scopeFilter),
    queryFn: async () => {
      const res = await client.providers.list(
        scopeFilter === 'all' ? undefined : (scopeFilter as ProviderScope),
      )
      return res.data
    },
  })

  const profiles = data ?? []
  const isOffline = error instanceof CcmOfflineError

  // Activate mutation
  const activateMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await client.providers.activate(id)
      return res.data
    },
    onSuccess: (profile) => {
      void qc.invalidateQueries({ queryKey: qk.providers.list() })
      setBanner({
        kind: 'success',
        message: `Activated "${profile.name}". Restart Claude Code to apply.`,
      })
    },
    onError: (err) => {
      setBanner({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Activate failed.',
      })
    },
  })

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await client.providers.delete(id)
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.providers.list() })
      setDeleteTarget(null)
      setBanner({ kind: 'success', message: 'Profile deleted.' })
    },
    onError: (err) => {
      setDeleteTarget(null)
      setBanner({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message.includes('active')
              ? 'Cannot delete active profile. Activate another first.'
              : err.message
            : 'Delete failed.',
      })
    },
  })

  // Import from settings.json (T13B-4)
  const importMutation = useMutation({
    mutationFn: async () => {
      const res = await client.settings.get('user' as SettingsScope)
      return res.data
    },
    onSuccess: (settings) => {
      const env = (settings.known.env ?? {}) as Record<string, string>
      const targetScope: ProviderScope = scopeFilter === 'all' ? 'global' : scopeFilter
      const detected = detectImportState(env, targetScope)
      setImportState(detected)
      setImportInitialStep(4) // jump to Step 5 (Name & scope) for review
      setEditProfile(null)
      setWizardOpen(true)
    },
    onError: () => {
      setBanner({ kind: 'error', message: 'Failed to read settings.json.' })
    },
  })

  const openCreate = useCallback(() => {
    setImportState(undefined)
    setImportInitialStep(0)
    setEditProfile(null)
    setWizardOpen(true)
  }, [])

  const openEdit = useCallback((profile: ProviderProfile) => {
    setImportState(undefined)
    setImportInitialStep(0)
    setEditProfile(profile)
    setWizardOpen(true)
  }, [])

  return (
    <div data-testid="screen-providers" style={{ padding: '18px 22px 28px' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          paddingBottom: '14px',
          marginBottom: '14px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div>
          <div
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              color: 'var(--ink-3)',
              marginBottom: '4px',
            }}
          >
            claude settings / <span style={{ color: 'var(--ink-2)' }}>provider profiles</span>
          </div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0, letterSpacing: '-.01em' }}>
            Model provider config
          </h1>
          <p style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}>
            Switch between API endpoints without editing JSON ·{' '}
            <strong>
              {profiles.length} profile{profiles.length !== 1 ? 's' : ''}
            </strong>
            {profiles.filter((p) => p.isActive).length > 0 &&
              ` · ${profiles.filter((p) => p.isActive).length} active`}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            data-testid="import-from-settings-btn"
            onClick={() => importMutation.mutate()}
            disabled={importMutation.isPending}
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: 'transparent',
              color: 'var(--ink-1)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
            }}
          >
            ↓ Import from settings.json
          </button>
          <button
            data-testid="create-profile-btn"
            onClick={openCreate}
            style={{
              padding: '6px 16px',
              fontSize: '12px',
              background: 'var(--accent)',
              color: '#1a0d07',
              border: '1px solid var(--accent-deep)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            + Create profile
          </button>
        </div>
      </div>

      {/* Scope filter */}
      <div style={{ marginBottom: '14px' }}>
        <ProviderScopeToggle value={scopeFilter} onChange={setScopeFilter} />
      </div>

      {/* Save banner */}
      <SaveBanner state={banner} onDismiss={() => setBanner(null)} data-testid="providers-banner" />

      {/* Offline */}
      {isOffline && (
        <div
          style={{
            padding: '10px 14px',
            background: 'var(--err-soft)',
            border: '1px solid var(--err)',
            borderRadius: 'var(--r-2)',
            fontSize: '12px',
            color: 'var(--err)',
            marginBottom: '12px',
          }}
        >
          CCM server unreachable.
        </div>
      )}

      {/* Profiles list */}
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          overflow: 'hidden',
        }}
      >
        {isLoading ? (
          <div
            data-testid="providers-loading"
            style={{
              padding: '24px',
              textAlign: 'center',
              color: 'var(--ink-3)',
              fontSize: '12px',
            }}
          >
            Loading profiles…
          </div>
        ) : profiles.length === 0 ? (
          <div
            data-testid="providers-empty"
            style={{
              padding: '32px',
              textAlign: 'center',
              color: 'var(--ink-3)',
              fontSize: '12px',
            }}
          >
            No provider profiles. Click <strong>Create profile</strong> to add one.
          </div>
        ) : (
          <table
            style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}
            aria-label="Provider profiles"
          >
            <thead>
              <tr>
                {['', 'Name', 'Type', 'Scope', 'Created', ''].map((h, i) => (
                  <th
                    key={i}
                    style={{
                      textAlign: 'left',
                      fontSize: '10.5px',
                      textTransform: 'uppercase',
                      letterSpacing: '.07em',
                      color: 'var(--ink-3)',
                      fontWeight: 500,
                      padding: '8px 12px',
                      borderBottom: '1px solid var(--border)',
                      background: 'var(--bg-2)',
                      ...(i === 0 ? { width: '12px' } : {}),
                      ...(i === 5 ? { textAlign: 'right' as const, width: '100px' } : {}),
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {profiles.map((profile) => (
                <tr
                  key={profile.id}
                  data-testid={`profile-row-${profile.id}`}
                  style={{
                    background: profile.isActive ? 'var(--ok-soft)' : 'transparent',
                    borderLeft: `3px solid ${profile.isActive ? 'var(--ok)' : 'transparent'}`,
                  }}
                >
                  {/* Active indicator */}
                  <td
                    style={{ padding: '10px 12px', borderBottom: '1px solid var(--border-soft)' }}
                  >
                    {profile.isActive && (
                      <span
                        data-testid={`active-indicator-${profile.id}`}
                        title="Active profile"
                        style={{
                          display: 'inline-block',
                          width: '8px',
                          height: '8px',
                          borderRadius: '50%',
                          background: 'var(--ok)',
                        }}
                      />
                    )}
                  </td>

                  {/* Name */}
                  <td
                    style={{
                      padding: '10px 12px',
                      borderBottom: '1px solid var(--border-soft)',
                      fontWeight: 500,
                      color: 'var(--ink-0)',
                    }}
                  >
                    {profile.name}
                    {profile.authValue && (
                      <div
                        style={{
                          fontSize: '10.5px',
                          color: 'var(--ink-3)',
                          fontFamily: 'var(--font-mono)',
                          marginTop: '2px',
                        }}
                      >
                        {/* Sprint 50D: show last 4 chars of plain authValue (no encryption). */}
                        {profile.authValue.length > 4
                          ? `***${profile.authValue.slice(-4)}`
                          : profile.authValue}
                      </div>
                    )}
                  </td>

                  {/* Type */}
                  <td
                    style={{ padding: '10px 12px', borderBottom: '1px solid var(--border-soft)' }}
                  >
                    <TypeBadge type={profile.providerType} />
                  </td>

                  {/* Scope */}
                  <td
                    style={{
                      padding: '10px 12px',
                      borderBottom: '1px solid var(--border-soft)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '11px',
                      color: 'var(--ink-2)',
                    }}
                  >
                    {profile.scope}
                  </td>

                  {/* Created */}
                  <td
                    style={{
                      padding: '10px 12px',
                      borderBottom: '1px solid var(--border-soft)',
                      color: 'var(--ink-3)',
                      fontSize: '11px',
                    }}
                  >
                    {relTime(profile.createdAt)}
                  </td>

                  {/* Actions */}
                  <td
                    style={{
                      padding: '10px 12px',
                      borderBottom: '1px solid var(--border-soft)',
                      textAlign: 'right',
                    }}
                  >
                    <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                      {!profile.isActive && (
                        <button
                          data-testid={`activate-button-${profile.id}`}
                          onClick={() => activateMutation.mutate(profile.id)}
                          disabled={activateMutation.isPending}
                          style={{
                            padding: '3px 8px',
                            fontSize: '11px',
                            background: 'var(--bg-3)',
                            color: 'var(--ink-1)',
                            border: '1px solid var(--border-strong)',
                            borderRadius: 'var(--r-2)',
                            cursor: 'pointer',
                          }}
                        >
                          Activate
                        </button>
                      )}
                      <button
                        data-testid={`edit-button-${profile.id}`}
                        aria-label={`Edit ${profile.name}`}
                        onClick={() => openEdit(profile)}
                        style={{
                          padding: '3px 7px',
                          fontSize: '11px',
                          background: 'transparent',
                          color: 'var(--ink-2)',
                          border: '1px solid var(--border-strong)',
                          borderRadius: 'var(--r-2)',
                          cursor: 'pointer',
                        }}
                      >
                        ✏
                      </button>
                      <button
                        data-testid={`delete-button-${profile.id}`}
                        aria-label={`Delete ${profile.name}`}
                        onClick={() => setDeleteTarget(profile)}
                        style={{
                          padding: '3px 7px',
                          fontSize: '11px',
                          background: 'transparent',
                          color: 'var(--err)',
                          border: '1px solid transparent',
                          borderRadius: 'var(--r-2)',
                          cursor: 'pointer',
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Wizard modal */}
      {wizardOpen && (
        <ProviderWizard
          editProfile={editProfile}
          {...(importState != null ? { importState } : {})}
          initialStep={importInitialStep}
          onClose={() => {
            setWizardOpen(false)
            setEditProfile(null)
            setImportState(undefined)
            setImportInitialStep(0)
          }}
        />
      )}

      {/* Delete confirm */}
      {deleteTarget != null && (
        <DangerousToggleModal
          label={`Delete: ${deleteTarget.name}`}
          fieldKey={deleteTarget.id}
          description={`This will permanently delete the "${deleteTarget.name}" provider profile. Auth credentials will be removed from encrypted storage.`}
          enabling={false}
          onConfirm={() => deleteMutation.mutate(deleteTarget.id)}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  )
}
