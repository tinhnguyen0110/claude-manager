/**
 * PluginCard — single plugin card (Sprint 63 T63-4).
 * Shows: type badge, name, version, description, marketplace pill,
 *        on/off toggle, contents inspector (T63-8), manifest viewer button (T63-7).
 */
import { useState } from 'react'
import type { PluginEntry } from '../../api/client'
import { getPluginTypeBadge, estimateContents, formatContents } from './plugin-format'

// ─── Manifest viewer modal ────────────────────────────────────────────────────

function ManifestModal({ plugin, onClose }: { plugin: PluginEntry; onClose: () => void }) {
  const manifest = {
    name: plugin.name,
    marketplace: plugin.marketplace,
    scope: plugin.scope,
    enabled: plugin.enabled,
    key: plugin.key,
    // In real implementation this would be fetched from a BE endpoint
    _note: 'Full manifest available when plugin provides plugin.json',
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Manifest: ${plugin.name}`}
      data-testid="plugin-manifest-modal"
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
          width: 'min(92vw, 600px)',
          maxHeight: '80vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: 'var(--sh-2)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 18px',
            borderBottom: '1px solid var(--border)',
            flexShrink: 0,
          }}
        >
          <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>
            Plugin manifest — {plugin.name}
          </h2>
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
        <div style={{ padding: '14px 18px', overflowY: 'auto' }}>
          <pre
            data-testid="plugin-manifest-content"
            style={{
              margin: 0,
              fontFamily: 'var(--font-mono)',
              fontSize: '12px',
              color: 'var(--ink-1)',
              background: 'var(--bg-1)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
              padding: '12px',
              overflowX: 'auto',
              whiteSpace: 'pre',
            }}
          >
            {JSON.stringify(manifest, null, 2)}
          </pre>
        </div>
      </div>
    </div>
  )
}

// ─── PluginCard ───────────────────────────────────────────────────────────────

export interface PluginCardProps {
  plugin: PluginEntry
  onToggle: (plugin: PluginEntry, enabled: boolean) => void
  isToggling?: boolean
}

export function PluginCard({ plugin, onToggle, isToggling = false }: PluginCardProps) {
  const [showManifest, setShowManifest] = useState(false)
  const badge = getPluginTypeBadge(plugin.name)
  const contents = estimateContents(plugin)
  const contentsStr = formatContents(contents)
  const typeLabel = badge.label

  return (
    <>
      {showManifest && <ManifestModal plugin={plugin} onClose={() => setShowManifest(false)} />}

      <div
        data-testid={`plugin-card-${plugin.name}`}
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '12px',
        }}
      >
        {/* Type badge */}
        <div style={{ flexShrink: 0, paddingTop: '2px' }}>
          <span
            data-testid={`plugin-type-${typeLabel}`}
            style={{
              padding: '2px 7px',
              fontSize: '10px',
              fontWeight: 700,
              background: badge.bg,
              border: `1px solid ${badge.border}`,
              borderRadius: '999px',
              color: badge.color,
              textTransform: 'uppercase',
              letterSpacing: '.04em',
              display: 'inline-block',
            }}
          >
            {typeLabel}
          </span>
        </div>

        {/* Content */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
              marginBottom: '3px',
            }}
          >
            <span style={{ fontWeight: 600, fontSize: '13px', color: 'var(--ink-0)' }}>
              {plugin.name}
            </span>
            {/* Marketplace pill */}
            <span
              style={{
                padding: '1px 6px',
                fontSize: '10px',
                background: 'var(--bg-3)',
                border: '1px solid var(--border)',
                borderRadius: '999px',
                color: 'var(--ink-3)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {plugin.marketplace}
            </span>
            {/* Scope */}
            <span
              style={{
                padding: '1px 6px',
                fontSize: '10px',
                background:
                  plugin.scope === 'project' ? 'var(--bg-3)' : 'var(--info-soft, var(--bg-3))',
                border: '1px solid var(--border)',
                borderRadius: '999px',
                color: 'var(--ink-3)',
              }}
            >
              {plugin.scope}
            </span>
          </div>

          {/* Plugin key (mono) */}
          <code
            style={{
              fontSize: '10.5px',
              fontFamily: 'var(--font-mono)',
              color: 'var(--ink-3)',
              display: 'block',
              marginBottom: '2px',
            }}
          >
            {plugin.key}
          </code>

          {/* T63-8: Contents inspector */}
          {contentsStr && (
            <div
              data-testid="plugin-contents"
              style={{
                fontSize: '10.5px',
                color: 'var(--ink-3)',
                fontFamily: 'var(--font-mono)',
                marginTop: '2px',
              }}
            >
              {contentsStr}
            </div>
          )}

          {/* View manifest */}
          <button
            data-testid={`plugin-manifest-btn-${plugin.name}`}
            onClick={() => setShowManifest(true)}
            style={{
              marginTop: '6px',
              padding: '2px 8px',
              fontSize: '10.5px',
              background: 'transparent',
              color: 'var(--accent)',
              border: '1px solid var(--accent-line)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
            }}
          >
            View manifest
          </button>
        </div>

        {/* Toggle */}
        <div style={{ flexShrink: 0, paddingTop: '2px' }}>
          <button
            data-testid={`plugin-toggle-${plugin.key}`}
            role="switch"
            aria-checked={plugin.enabled}
            aria-label={`${plugin.enabled ? 'Disable' : 'Enable'} ${plugin.name}`}
            disabled={isToggling}
            onClick={() => onToggle(plugin, !plugin.enabled)}
            style={{
              width: '32px',
              height: '18px',
              borderRadius: '999px',
              background: plugin.enabled ? 'var(--ok)' : 'var(--bg-4)',
              border: 'none',
              cursor: isToggling ? 'not-allowed' : 'pointer',
              position: 'relative',
              padding: 0,
              transition: 'background 200ms',
              opacity: isToggling ? 0.6 : 1,
            }}
          >
            <span
              style={{
                position: 'absolute',
                top: '3px',
                left: plugin.enabled ? '16px' : '3px',
                width: '12px',
                height: '12px',
                borderRadius: '50%',
                background: '#fff',
                transition: 'left 200ms',
                display: 'block',
              }}
            />
          </button>
        </div>
      </div>
    </>
  )
}
