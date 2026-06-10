/**
 * ProvidersInternal — internal sub-components for ProvidersManager (Sprint 74 T74-2 extraction).
 * Extracted from ProvidersManager.tsx. Behavior identical.
 * Imports: ProviderListItem, ProviderProfile, ProviderProfileCreate, ProviderProfileUpdate, Scope.
 */
import { useState, useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  client,
  type ProviderProfile,
  type ProviderProfileCreate,
  type ProviderProfileUpdate,
} from '../../../api/client'
import { qk } from '../../../lib/queryClient'
import { ProviderListItem } from '../ProviderListItem'

export type Scope = 'global' | 'project'

const PROVIDER_TYPES = ['anthropic', 'bedrock', 'vertex', 'foundry', 'custom'] as const
const AUTH_TYPES = ['api_key', 'bearer', 'aws', 'gcp', 'none'] as const

function previewEnv(p: ProviderProfile): Record<string, string> {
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

// ─── Left column: Profile list ────────────────────────────────────────────────

export function ProfileList({
  profiles,
  scope: _scope,
  selectedId,
  onSelect,
}: {
  profiles: ProviderProfile[]
  scope: Scope
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  return (
    <div
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          padding: '10px 14px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <h3 style={{ margin: 0, fontSize: '12px', fontWeight: 600 }}>Profiles</h3>
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)', fontFamily: 'var(--font-mono)' }}>
          {profiles.length}
        </span>
      </div>
      <div style={{ maxHeight: '600px', overflowY: 'auto' }}>
        {profiles.length === 0 ? (
          <div
            style={{
              padding: '24px',
              textAlign: 'center',
              color: 'var(--ink-3)',
              fontSize: '11.5px',
            }}
          >
            No profiles. Click + New profile.
          </div>
        ) : (
          profiles.map((p, i) => (
            <ProviderListItem
              key={p.id}
              profile={p}
              first={i === 0}
              selected={p.id === selectedId}
              onClick={() => onSelect(p.id)}
            />
          ))
        )}
      </div>
    </div>
  )
}

export function ProfileCard({
  profile,
  first,
  selected,
  onClick,
}: {
  profile: ProviderProfile
  first: boolean
  selected: boolean
  onClick: () => void
}) {
  const sonnetModel = profile.modelMappings?.['sonnet']
  return (
    <div
      onClick={onClick}
      data-testid={`profile-card-${profile.id}`}
      style={{
        padding: '11px 12px',
        borderTop: first ? 'none' : '1px solid var(--border-soft)',
        background: selected ? 'var(--bg-3)' : 'transparent',
        borderLeft: selected ? '2px solid var(--accent)' : '2px solid transparent',
        cursor: 'pointer',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
        <span style={{ fontWeight: 600, fontSize: '12.5px' }}>{profile.name}</span>
        {profile.isActive && (
          <span
            data-testid={`active-${profile.id}`}
            style={{
              marginLeft: 'auto',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '1px 6px',
              fontSize: '10px',
              fontFamily: 'var(--font-mono)',
              background: 'var(--ok-soft)',
              border: '1px solid #2a4a2c',
              color: 'var(--ok)',
              borderRadius: '999px',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: 'var(--ok)',
                display: 'inline-block',
              }}
            />
            active
          </span>
        )}
      </div>
      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
        <Pill>{profile.providerType}</Pill>
        <Pill>{profile.scope}</Pill>
        {sonnetModel && <Pill style={{ marginLeft: 'auto' }}>{sonnetModel.slice(0, 18)}</Pill>}
      </div>
    </div>
  )
}

export function Pill({
  children,
  style,
}: {
  children: React.ReactNode
  style?: React.CSSProperties
}) {
  return (
    <span
      style={{
        padding: '1px 6px',
        fontSize: '10px',
        fontFamily: 'var(--font-mono)',
        background: 'var(--bg-3)',
        border: '1px solid var(--border)',
        color: 'var(--ink-2)',
        borderRadius: 'var(--r-2)',
        ...style,
      }}
    >
      {children}
    </span>
  )
}

// ─── Middle column: Editor (Sprint 50E — flat form, no wizard) ────────────────

export function ProfileEditor({
  profile,
  onActivate,
  activatePending,
  onDelete,
}: {
  profile: ProviderProfile | null
  onActivate: () => void
  activatePending: boolean
  onDelete: () => void
}) {
  const qc = useQueryClient()
  const [draft, setDraft] = useState<{
    haiku: string
    sonnet: string
    opus: string
    baseUrl: string
    authValue: string
  }>({ haiku: '', sonnet: '', opus: '', baseUrl: '', authValue: '' })
  const [showAuth, setShowAuth] = useState(false)

  // Sync draft when profile selection changes
  useEffect(() => {
    if (profile) {
      const mm = profile.modelMappings ?? {}
      setDraft({
        haiku: mm['haiku'] ?? '',
        sonnet: mm['sonnet'] ?? '',
        opus: mm['opus'] ?? '',
        baseUrl: profile.baseUrl ?? '',
        authValue: profile.authValue ?? '',
      })
      setShowAuth(false)
    }
  }, [profile])

  const updateMutation = useMutation({
    mutationFn: async (id: string) => {
      const update: ProviderProfileUpdate = {
        modelMappings: { haiku: draft.haiku, sonnet: draft.sonnet, opus: draft.opus },
        ...(draft.baseUrl ? { baseUrl: draft.baseUrl } : {}),
        authValue: draft.authValue,
      }
      return (await client.providers.update(id, update)).data
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.providers.list() })
    },
  })

  if (profile == null) {
    return (
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          padding: '32px',
          textAlign: 'center',
          color: 'var(--ink-3)',
          fontSize: '12px',
        }}
      >
        Select a profile to edit.
      </div>
    )
  }

  const dirty =
    profile.modelMappings?.['haiku'] !== draft.haiku ||
    profile.modelMappings?.['sonnet'] !== draft.sonnet ||
    profile.modelMappings?.['opus'] !== draft.opus ||
    (profile.baseUrl ?? '') !== draft.baseUrl ||
    (profile.authValue ?? '') !== draft.authValue

  return (
    <div
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
      }}
    >
      <div
        style={{
          padding: '10px 14px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '8px',
          flexWrap: 'wrap',
        }}
      >
        <h3 style={{ margin: 0, fontSize: '12px', fontWeight: 600 }}>
          ✎ Edit · <span style={{ fontFamily: 'var(--font-mono)' }}>{profile.name}</span>
        </h3>
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)', fontFamily: 'var(--font-mono)' }}>
          {profile.providerType} · {profile.authType} · {profile.scope}
        </span>
      </div>

      <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Connection */}
        <Section title="Connection">
          <Field label="Base URL">
            <input
              type="text"
              value={draft.baseUrl}
              onChange={(e) => setDraft((d) => ({ ...d, baseUrl: e.target.value }))}
              placeholder="https://api.anthropic.com (or proxy URL)"
              data-testid="edit-base-url"
              style={inputStyle}
            />
          </Field>
          <Field label={`Auth value (${profile.authType})`}>
            <div style={{ display: 'flex', gap: '6px' }}>
              <input
                type={showAuth ? 'text' : 'password'}
                value={draft.authValue}
                onChange={(e) => setDraft((d) => ({ ...d, authValue: e.target.value }))}
                placeholder={
                  profile.authType === 'api_key'
                    ? 'sk-ant-api03-...'
                    : profile.authType === 'bearer'
                      ? 'Bearer token / proxy auth token'
                      : profile.authType === 'aws'
                        ? 'AWS bearer token (Bedrock)'
                        : 'Auth value'
                }
                data-testid="edit-auth-value"
                style={{ ...inputStyle, flex: 1, fontFamily: 'var(--font-mono)' }}
              />
              <button
                type="button"
                onClick={() => setShowAuth((s) => !s)}
                data-testid="toggle-auth-visibility"
                style={{
                  padding: '6px 10px',
                  fontSize: '11px',
                  background: 'var(--bg-3)',
                  color: 'var(--ink-2)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--r-2)',
                  cursor: 'pointer',
                }}
              >
                {showAuth ? '🙈 Hide' : '👁 Show'}
              </button>
            </div>
          </Field>
          {profile.authValue === '' && (
            <p style={{ margin: 0, fontSize: '10.5px', color: 'var(--warn)' }}>
              ⚠ Legacy encrypted profile — value lost. Re-enter to restore.
            </p>
          )}
        </Section>

        {/* Model mapping */}
        <Section title="Model mapping">
          {(['sonnet', 'opus', 'haiku'] as const).map((alias) => (
            <Field key={alias} label={alias}>
              <input
                type="text"
                value={draft[alias]}
                onChange={(e) => setDraft((d) => ({ ...d, [alias]: e.target.value }))}
                placeholder={`claude-${alias}-4-6 or proxy model name`}
                data-testid={`edit-${alias}`}
                style={inputStyle}
              />
            </Field>
          ))}
        </Section>

        {/* Action bar */}
        <div
          style={{
            display: 'flex',
            gap: '8px',
            paddingTop: '12px',
            borderTop: '1px dashed var(--border)',
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          <button
            onClick={() => updateMutation.mutate(profile.id)}
            disabled={!dirty || updateMutation.isPending}
            data-testid="save-btn"
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: dirty ? 'var(--accent)' : 'var(--bg-3)',
              color: dirty ? 'var(--bg-0)' : 'var(--ink-3)',
              border: 'none',
              borderRadius: 'var(--r-2)',
              cursor: dirty && !updateMutation.isPending ? 'pointer' : 'not-allowed',
              fontWeight: 500,
            }}
          >
            {updateMutation.isPending ? 'Saving…' : dirty ? '💾 Save changes' : 'No changes'}
          </button>
          {!profile.isActive && (
            <button
              onClick={onActivate}
              disabled={activatePending}
              data-testid={`activate-${profile.id}`}
              style={{
                padding: '6px 12px',
                fontSize: '12px',
                background: 'var(--bg-3)',
                color: 'var(--ink-1)',
                border: '1px solid var(--border-strong)',
                borderRadius: 'var(--r-2)',
                cursor: 'pointer',
              }}
            >
              {activatePending ? 'Activating…' : 'Activate'}
            </button>
          )}
          <div style={{ flex: 1 }} />
          <button
            onClick={onDelete}
            data-testid={`delete-${profile.id}`}
            style={{
              padding: '6px 12px',
              fontSize: '12px',
              background: 'transparent',
              color: 'var(--err)',
              border: '1px solid var(--err)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
            }}
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  )
}

export function Section({
  title,
  right,
  children,
}: {
  title: string
  right?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '8px',
          fontSize: '11.5px',
          fontWeight: 600,
          color: 'var(--ink-1)',
          textTransform: 'uppercase',
          letterSpacing: '.05em',
        }}
      >
        <span>{title}</span>
        {right}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>{children}</div>
    </div>
  )
}

// ─── Right column: Live JSON preview + warnings ───────────────────────────────

export function PreviewPanel({
  selected,
  active,
}: {
  selected: ProviderProfile | null
  active: ProviderProfile | null
}) {
  const env = selected ? previewEnv(selected) : {}
  const willReplace = active && selected && active.id !== selected.id

  return (
    <div
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          padding: '10px 14px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <h3 style={{ margin: 0, fontSize: '12px', fontWeight: 600 }}>Live JSON preview</h3>
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>env that will write</span>
      </div>
      <div style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {/* JSON code block */}
        <pre
          data-testid="env-preview"
          style={{
            margin: 0,
            padding: '10px',
            background: 'var(--bg-3)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-2)',
            fontSize: '10.5px',
            fontFamily: 'var(--font-mono)',
            color: 'var(--ink-1)',
            overflow: 'auto',
            maxHeight: '320px',
            lineHeight: 1.5,
          }}
        >
          {selected ? JSON.stringify(env, null, 2) : '// Select a profile'}
        </pre>

        {/* Activation warning */}
        {willReplace && (
          <div
            data-testid="activation-warning"
            style={{
              padding: '8px 10px',
              background: 'var(--warn-soft)',
              border: '1px solid #4a3a1f',
              borderRadius: 'var(--r-2)',
              fontSize: '11px',
              color: 'var(--ink-1)',
              lineHeight: 1.5,
            }}
          >
            ⚠ Activating <b>{selected!.name}</b> will replace the active profile (
            <b>{active!.name}</b>) on next session.
          </div>
        )}

        {/* Auth fields */}
        <div>
          <div
            style={{
              fontSize: '10.5px',
              textTransform: 'uppercase',
              letterSpacing: '.06em',
              color: 'var(--ink-3)',
              marginBottom: '6px',
            }}
          >
            Auth fields
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '11.5px',
              color: 'var(--ink-2)',
            }}
          >
            🔒 1 field encrypted at rest (AES-256-GCM, Sprint 13A)
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Modals (unchanged from Sprint 50) ────────────────────────────────────────

export function NewProviderModal({
  scope,
  onClose,
  onCreated,
}: {
  scope: Scope
  onClose: () => void
  onCreated: () => void
}) {
  const [name, setName] = useState('')
  const [providerType, setProviderType] = useState<(typeof PROVIDER_TYPES)[number]>('anthropic')
  const [authType, setAuthType] = useState<(typeof AUTH_TYPES)[number]>('api_key')
  const [authValue, setAuthValue] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [error, setError] = useState<string | null>(null)

  const createMutation = useMutation({
    mutationFn: async () => {
      const body: ProviderProfileCreate = {
        name,
        providerType,
        authType,
        authValue,
        scope,
        modelMappings: {
          sonnet: 'claude-sonnet-4-6',
          opus: 'claude-opus-4-7',
          haiku: 'claude-haiku-4-5',
        },
        ...(baseUrl ? { baseUrl } : {}),
      }
      return (await client.providers.create(body)).data
    },
    onSuccess: onCreated,
    onError: (err) => setError(err instanceof Error ? err.message : String(err)),
  })

  const canSubmit = name.length > 0 && authValue.length > 0 && !createMutation.isPending

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9000,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (canSubmit) createMutation.mutate()
        }}
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--r-3)',
          padding: '20px',
          width: '480px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>New profile · {scope}</h2>

        <Field label="Name">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="anthropic-direct / bedrock-prod / local-proxy"
            data-testid="new-name"
            autoFocus
            style={inputStyle}
          />
        </Field>

        <Field label="Provider Type">
          <select
            value={providerType}
            onChange={(e) => setProviderType(e.target.value as (typeof PROVIDER_TYPES)[number])}
            data-testid="new-type"
            style={inputStyle}
          >
            {PROVIDER_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Auth Type">
          <select
            value={authType}
            onChange={(e) => setAuthType(e.target.value as (typeof AUTH_TYPES)[number])}
            data-testid="new-auth-type"
            style={inputStyle}
          >
            {AUTH_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Auth Value (encrypted at rest)">
          <input
            type="password"
            value={authValue}
            onChange={(e) => setAuthValue(e.target.value)}
            placeholder="sk-ant-... or aws-secret-... or oauth-token"
            data-testid="new-auth-value"
            style={inputStyle}
          />
        </Field>

        <Field label="Base URL (optional — for proxy/Bedrock)">
          <input
            type="text"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://proxy.example.com/"
            data-testid="new-base-url"
            style={inputStyle}
          />
        </Field>

        <div style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
          🔒 AES-256-GCM at rest. Stored in ~/.ccm/data/ccm.db only. Model mappings default to
          Sonnet 4.6 / Opus 4.7 / Haiku 4.5 — edit after creation.
        </div>

        {error && (
          <div
            style={{
              padding: '8px 10px',
              background: 'var(--err-soft)',
              border: '1px solid var(--err)',
              borderRadius: 'var(--r-2)',
              fontSize: '11.5px',
              color: 'var(--err)',
            }}
          >
            {error}
          </div>
        )}

        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '6px' }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: 'var(--bg-3)',
              color: 'var(--ink-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            data-testid="new-submit"
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: canSubmit ? 'var(--accent)' : 'var(--bg-3)',
              color: canSubmit ? 'var(--bg-0)' : 'var(--ink-3)',
              border: 'none',
              borderRadius: 'var(--r-2)',
              cursor: canSubmit ? 'pointer' : 'not-allowed',
              fontWeight: 500,
            }}
          >
            {createMutation.isPending ? 'Creating…' : 'Create'}
          </button>
        </div>
      </form>
    </div>
  )
}

export function ConfirmDeleteModal({
  provider,
  onClose,
  onConfirm,
  pending,
}: {
  provider: ProviderProfile
  onClose: () => void
  onConfirm: () => void
  pending: boolean
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9100,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--err)',
          borderRadius: 'var(--r-3)',
          padding: '20px',
          width: '420px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: 'var(--err)' }}>
          Delete profile?
        </h2>
        <p style={{ margin: 0, color: 'var(--ink-1)', fontSize: '12.5px', lineHeight: 1.5 }}>
          This will permanently remove <b>{provider.name}</b> from {provider.scope} scope.
          {provider.isActive &&
            ' This is the ACTIVE profile — sessions using it may fail until you activate another.'}
        </p>
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '6px' }}>
          <button
            onClick={onClose}
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: 'var(--bg-3)',
              color: 'var(--ink-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={pending}
            data-testid="confirm-delete"
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: 'var(--err)',
              color: 'var(--ink-0)',
              border: 'none',
              borderRadius: 'var(--r-2)',
              cursor: pending ? 'not-allowed' : 'pointer',
              fontWeight: 500,
              opacity: pending ? 0.5 : 1,
            }}
          >
            {pending ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Shared ───────────────────────────────────────────────────────────────────

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <span style={{ fontSize: '11px', color: 'var(--ink-2)', fontWeight: 500 }}>{label}</span>
      {children}
    </label>
  )
}

const inputStyle: React.CSSProperties = {
  padding: '6px 10px',
  fontSize: '12px',
  background: 'var(--bg-3)',
  color: 'var(--ink-0)',
  border: '1px solid var(--border)',
  borderRadius: 'var(--r-2)',
  fontFamily: 'var(--font-mono)',
  width: '100%',
  boxSizing: 'border-box',
}
