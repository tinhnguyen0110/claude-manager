/**
 * PluginsInternal — internal sub-components for PluginsManager (Sprint 74 T74-3 extraction).
 * Extracted from PluginsManager.tsx. Behavior identical.
 */
import { useCallback, useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { client, CcmOfflineError, type MarketplaceEntry, type PluginEntry } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { SaveBanner, type SaveBannerState } from '../settings-shared/SaveBanner'
import { DangerousToggleModal } from '../settings-shared/DangerousToggleModal'
import { useEscapeKey } from '../../hooks/useEscapeKey'

// ─── Constants ────────────────────────────────────────────────────────────────

const RESERVED_MARKETPLACES = new Set(['claude-plugins-official'])

// ─── Helpers ──────────────────────────────────────────────────────────────────

function pluginTypeBadge(name: string): { label: string; color: string } {
  const n = name.toLowerCase()
  if (n.includes('lsp') || n.includes('language-server'))
    return { label: 'LSP', color: 'var(--info, var(--ink-2))' }
  if (n.includes('agent')) return { label: 'Agent', color: 'var(--accent)' }
  if (n.includes('skill')) return { label: 'Skill', color: 'var(--ok)' }
  if (n.includes('hook')) return { label: 'Hook', color: 'var(--warn)' }
  return { label: 'Plugin', color: 'var(--ink-3)' }
}

// ─── Add Marketplace modal ────────────────────────────────────────────────────

export function AddMarketplaceModal({
  onClose,
  onSave,
  isSaving,
  saveError,
}: {
  onClose: () => void
  onSave: (name: string, repo: string) => Promise<void>
  isSaving: boolean
  saveError: string | null
}) {
  const [name, setName] = useState('')
  const [repo, setRepo] = useState('')
  const [nameErr, setNameErr] = useState<string | null>(null)
  const [repoErr, setRepoErr] = useState<string | null>(null)

  useEscapeKey(onClose)

  const handleSave = async () => {
    setNameErr(null)
    setRepoErr(null)
    if (!name.trim()) {
      setNameErr('Name is required')
      return
    }
    if (!repo.trim() || !repo.includes('/')) {
      setRepoErr('Repo must be org/repo format')
      return
    }
    await onSave(name.trim(), repo.trim())
  }

  const inputStyle = {
    width: '100%',
    padding: '7px 10px',
    fontSize: '13px',
    background: 'var(--bg-1)',
    border: '1px solid var(--border-strong)',
    borderRadius: 'var(--r-2)',
    color: 'var(--ink-0)',
    boxSizing: 'border-box' as const,
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add marketplace"
      data-testid="add-marketplace-modal"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.55)',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--r-3)',
          padding: '20px',
          maxWidth: '420px',
          width: '90vw',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          boxShadow: 'var(--sh-2)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Add marketplace</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--ink-3)',
              cursor: 'pointer',
              fontSize: '18px',
            }}
          >
            ✕
          </button>
        </div>
        {saveError && (
          <div
            style={{
              padding: '8px 10px',
              background: 'var(--err-soft)',
              border: '1px solid var(--err)',
              borderRadius: 'var(--r-2)',
              fontSize: '12px',
              color: 'var(--err)',
            }}
          >
            {saveError}
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label
            htmlFor="mkt-name"
            style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
          >
            Name
          </label>
          <input
            id="mkt-name"
            data-testid="marketplace-name-input"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setNameErr(null)
            }}
            placeholder="my-marketplace"
            style={{
              ...inputStyle,
              fontFamily: 'var(--font-mono)',
              border: `1px solid ${nameErr ? 'var(--err)' : 'var(--border-strong)'}`,
            }}
          />
          {nameErr && <span style={{ fontSize: '11px', color: 'var(--err)' }}>{nameErr}</span>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label
            htmlFor="mkt-repo"
            style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
          >
            GitHub repo <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(owner/repo)</span>
          </label>
          <input
            id="mkt-repo"
            data-testid="marketplace-repo-input"
            type="text"
            value={repo}
            onChange={(e) => {
              setRepo(e.target.value)
              setRepoErr(null)
            }}
            placeholder="org/repo-name"
            style={{
              ...inputStyle,
              fontFamily: 'var(--font-mono)',
              border: `1px solid ${repoErr ? 'var(--err)' : 'var(--border-strong)'}`,
            }}
          />
          {repoErr && <span style={{ fontSize: '11px', color: 'var(--err)' }}>{repoErr}</span>}
        </div>
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button
            onClick={onClose}
            disabled={isSaving}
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
            Cancel
          </button>
          <button
            data-testid="marketplace-save-btn"
            onClick={() => void handleSave()}
            disabled={isSaving}
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: 'var(--accent)',
              color: '#1a0d07',
              border: '1px solid var(--accent-deep)',
              borderRadius: 'var(--r-2)',
              cursor: isSaving ? 'not-allowed' : 'pointer',
              fontWeight: 600,
            }}
          >
            {isSaving ? 'Adding…' : 'Add'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Marketplace section ──────────────────────────────────────────────────────

export function MarketplacesSection({
  marketplaces,
  isLoading,
  onAdd,
  onDelete,
}: {
  marketplaces: MarketplaceEntry[]
  isLoading: boolean
  onAdd: () => void
  onDelete: (m: MarketplaceEntry) => void
}) {
  return (
    <section data-testid="marketplaces-section">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '10px',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: 'var(--ink-0)' }}>
          Marketplaces{' '}
          <span
            style={{
              fontSize: '10.5px',
              color: 'var(--ink-3)',
              fontWeight: 400,
              fontFamily: 'var(--font-mono)',
              marginLeft: '6px',
            }}
          >
            {marketplaces.length}
          </span>
        </h2>
        <button
          data-testid="add-marketplace-btn"
          onClick={onAdd}
          style={{
            padding: '4px 12px',
            fontSize: '11.5px',
            background: 'var(--bg-3)',
            color: 'var(--ink-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
          }}
        >
          + Add Marketplace
        </button>
      </div>

      {isLoading ? (
        <div
          data-testid="marketplaces-loading"
          style={{ padding: '20px', textAlign: 'center', color: 'var(--ink-3)', fontSize: '12px' }}
        >
          Loading marketplaces…
        </div>
      ) : marketplaces.length === 0 ? (
        <div
          data-testid="marketplaces-empty"
          style={{ padding: '20px', textAlign: 'center', color: 'var(--ink-3)', fontSize: '12px' }}
        >
          Add a marketplace to get started
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {marketplaces.map((m) => {
            const isReserved = RESERVED_MARKETPLACES.has(m.name)
            return (
              <div
                key={m.name}
                data-testid={`marketplace-card-${m.name}`}
                style={{
                  background: 'var(--bg-2)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--r-2)',
                  padding: '10px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontWeight: 600, fontSize: '12.5px', color: 'var(--ink-0)' }}>
                      {m.name}
                    </span>
                    {isReserved && (
                      <span
                        style={{
                          padding: '1px 6px',
                          fontSize: '9.5px',
                          background: 'var(--ok-soft)',
                          border: '1px solid #2a4a2c',
                          borderRadius: '999px',
                          color: 'var(--ok)',
                          fontWeight: 500,
                        }}
                      >
                        Built-in
                      </span>
                    )}
                    <span
                      style={{
                        padding: '1px 6px',
                        fontSize: '10px',
                        background: 'var(--bg-3)',
                        border: '1px solid var(--border)',
                        borderRadius: '999px',
                        color: 'var(--ink-3)',
                      }}
                    >
                      {m.scope}
                    </span>
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '11px',
                      color: 'var(--ink-3)',
                      marginTop: '2px',
                    }}
                  >
                    {m.source.repo}
                  </div>
                </div>
                <button
                  data-testid={`delete-marketplace-${m.name}`}
                  onClick={() => !isReserved && onDelete(m)}
                  disabled={isReserved}
                  title={
                    isReserved
                      ? 'claude-plugins-official cannot be deleted — would remove built-in plugins'
                      : `Delete ${m.name}`
                  }
                  style={{
                    padding: '3px 8px',
                    fontSize: '11px',
                    background: 'transparent',
                    color: isReserved ? 'var(--ink-4)' : 'var(--err)',
                    border: `1px solid ${isReserved ? 'var(--border)' : 'transparent'}`,
                    borderRadius: 'var(--r-2)',
                    cursor: isReserved ? 'not-allowed' : 'pointer',
                  }}
                >
                  ✕
                </button>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

// ─── Plugins section ──────────────────────────────────────────────────────────

export function PluginsSection({
  plugins,
  isLoading,
  marketplaceNames,
  onToggle,
  onInstall,
}: {
  plugins: PluginEntry[]
  isLoading: boolean
  marketplaceNames: string[]
  onToggle: (plugin: PluginEntry) => void
  onInstall: (spec: string) => Promise<void>
}) {
  const [installSpec, setInstallSpec] = useState('')
  const [installError, setInstallError] = useState<string | null>(null)
  const [isInstalling, setIsInstalling] = useState(false)

  // Group by marketplace
  const grouped = useMemo(() => {
    const map: Record<string, PluginEntry[]> = {}
    for (const p of plugins) {
      if (!map[p.marketplace]) map[p.marketplace] = []
      map[p.marketplace]!.push(p)
    }
    return map
  }, [plugins])

  const handleInstall = async () => {
    setInstallError(null)
    const spec = installSpec.trim()
    if (!spec.includes('@') || spec.split('@').length !== 2) {
      setInstallError('Format must be <plugin-name>@<marketplace-name>')
      return
    }
    const [, mktName] = spec.split('@')
    if (!marketplaceNames.includes(mktName ?? '')) {
      setInstallError('Marketplace not found. Add it first.')
      return
    }
    setIsInstalling(true)
    try {
      await onInstall(spec)
      setInstallSpec('')
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : 'Install failed.')
    } finally {
      setIsInstalling(false)
    }
  }

  return (
    <section data-testid="plugins-section">
      <h2 style={{ margin: '0 0 10px', fontSize: '14px', fontWeight: 600, color: 'var(--ink-0)' }}>
        Installed Plugins{' '}
        <span
          style={{
            fontSize: '10.5px',
            color: 'var(--ink-3)',
            fontWeight: 400,
            fontFamily: 'var(--font-mono)',
            marginLeft: '6px',
          }}
        >
          {plugins.length}
        </span>
      </h2>

      {isLoading ? (
        <div
          style={{ padding: '20px', textAlign: 'center', color: 'var(--ink-3)', fontSize: '12px' }}
        >
          Loading plugins…
        </div>
      ) : plugins.length === 0 ? (
        <div
          data-testid="plugins-empty"
          style={{ padding: '20px', textAlign: 'center', color: 'var(--ink-3)', fontSize: '12px' }}
        >
          No plugins installed. Use the install form below to add one.
        </div>
      ) : (
        <div
          style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '14px' }}
        >
          {Object.entries(grouped).map(([marketplace, mktPlugins]) => (
            <div key={marketplace}>
              <div
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  color: 'var(--ink-3)',
                  textTransform: 'uppercase',
                  letterSpacing: '.05em',
                  marginBottom: '6px',
                }}
              >
                {marketplace}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {mktPlugins.map((p) => {
                  const badge = pluginTypeBadge(p.name)
                  return (
                    <div
                      key={p.key}
                      data-testid={`plugin-row-${p.key}`}
                      style={{
                        background: 'var(--bg-2)',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--r-2)',
                        padding: '8px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                      }}
                    >
                      {/* Toggle */}
                      <button
                        data-testid={`plugin-toggle-${p.key}`}
                        role="switch"
                        aria-checked={p.enabled}
                        aria-label={`${p.enabled ? 'Disable' : 'Enable'} ${p.name}`}
                        onClick={() => onToggle(p)}
                        style={{
                          width: '28px',
                          height: '16px',
                          borderRadius: '999px',
                          background: p.enabled ? 'var(--ok)' : 'var(--bg-4)',
                          border: 'none',
                          cursor: 'pointer',
                          position: 'relative',
                          padding: 0,
                          flexShrink: 0,
                          transition: 'background 200ms',
                        }}
                      >
                        <span
                          style={{
                            position: 'absolute',
                            top: '2px',
                            left: p.enabled ? '14px' : '2px',
                            width: '12px',
                            height: '12px',
                            borderRadius: '50%',
                            background: '#fff',
                            transition: 'left 200ms',
                            display: 'block',
                          }}
                        />
                      </button>
                      <span
                        style={{
                          fontWeight: 500,
                          fontSize: '12.5px',
                          color: 'var(--ink-0)',
                          flex: 1,
                        }}
                      >
                        {p.name}
                      </span>
                      <span
                        style={{
                          padding: '1px 6px',
                          fontSize: '10px',
                          background: 'var(--bg-3)',
                          border: `1px solid var(--border)`,
                          borderRadius: '999px',
                          color: badge.color,
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        {badge.label}
                      </span>
                      <span
                        style={{
                          padding: '1px 6px',
                          fontSize: '10px',
                          background: 'var(--bg-3)',
                          border: '1px solid var(--border)',
                          borderRadius: '999px',
                          color: 'var(--ink-3)',
                        }}
                      >
                        {p.scope}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Install form */}
      <div
        data-testid="install-form"
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          padding: '14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--ink-0)' }}>
          Install plugin
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <input
              data-testid="install-spec-input"
              type="text"
              value={installSpec}
              onChange={(e) => {
                setInstallSpec(e.target.value)
                setInstallError(null)
              }}
              placeholder="plugin-name@marketplace-name"
              style={{
                width: '100%',
                padding: '7px 10px',
                fontSize: '13px',
                fontFamily: 'var(--font-mono)',
                background: 'var(--bg-1)',
                border: `1px solid ${installError ? 'var(--err)' : 'var(--border-strong)'}`,
                borderRadius: 'var(--r-2)',
                color: 'var(--ink-0)',
                boxSizing: 'border-box',
              }}
            />
            {installError && (
              <span data-testid="install-error" style={{ fontSize: '11px', color: 'var(--err)' }}>
                {installError}
              </span>
            )}
          </div>
          <button
            data-testid="install-btn"
            onClick={() => void handleInstall()}
            disabled={isInstalling || !installSpec.trim()}
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: 'var(--accent)',
              color: '#1a0d07',
              border: '1px solid var(--accent-deep)',
              borderRadius: 'var(--r-2)',
              cursor: isInstalling || !installSpec.trim() ? 'not-allowed' : 'pointer',
              fontWeight: 600,
              flexShrink: 0,
            }}
          >
            {isInstalling ? 'Installing…' : 'Install'}
          </button>
        </div>
        <div style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
          Format:{' '}
          <code style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
            plugin-name@marketplace-name
          </code>{' '}
          · Available: {marketplaceNames.join(', ') || '(none)'}
        </div>
      </div>
    </section>
  )
}
