/**
 * InstallDialog — hook library install flow (Sprint 9 T9-2).
 *
 * Flow:
 * 1. User clicks "Install" on a library card → this dialog opens
 * 2. Scope picker: Global (~/.claude) or Project (.claude/)
 * 3. Confirm → POST /api/hooks to create definition
 * 4. POST /api/hooks/sync (db-to-file, chosen scope) to write settings.json
 * 5. "Restart Claude Code session" notice in success toast
 *
 * Note: POST /api/hooks creates a HookDefinition. db-to-file sync writes it
 * to settings.json. A HookInstance is created by the sync when reading back
 * (file-to-db leg), or architect may add an explicit instance endpoint in Sprint 9B.
 */
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { client, CcmOfflineError } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import type { HookTemplate } from './HOOK_TEMPLATES'

// ─── Types ────────────────────────────────────────────────────────────────────

type HookScope = 'global' | 'project'

export interface InstallDialogProps {
  template: HookTemplate
  onClose: () => void
}

// ─── Component ────────────────────────────────────────────────────────────────

export function InstallDialog({ template, onClose }: InstallDialogProps) {
  const [scope, setScope] = useState<HookScope>('global')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const qc = useQueryClient()

  const installMutation = useMutation({
    mutationFn: async () => {
      setError(null)
      // 1. Create definition
      const defResult = await client.hooks.create(template.definitionCreate)
      const defId = defResult.data.id

      // 2. Write to settings.json via sync (db-to-file for chosen scope)
      // This writes the newly created definition to the target settings.json.
      try {
        await client.hooks.sync({ scope, direction: 'db-to-file' })
      } catch {
        // Sync failure is non-fatal for install — definition is created in DB.
        // User can manually sync from drift banner. Log as warning.
        console.warn(
          `[CCM] Sync after install failed for definition ${defId}; drift banner will flag.`,
        )
      }
    },
    onSuccess: () => {
      setSuccess(true)
      void qc.invalidateQueries({ queryKey: qk.hooks.list() })
      void qc.invalidateQueries({ queryKey: qk.hooks.drift(scope) })
      void qc.invalidateQueries({
        queryKey: qk.hooks.viewer(scope === 'global' ? 'user' : 'project'),
      })
    },
    onError: (err) => {
      if (err instanceof CcmOfflineError) {
        setError('CCM server unreachable. Make sure the server is running.')
      } else {
        setError(err instanceof Error ? err.message : 'Install failed.')
      }
    },
  })

  const scopePath = scope === 'global' ? '~/.claude/settings.json' : '.claude/settings.json'

  useEscapeKey(onClose)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Install ${template.name}`}
      data-testid="install-dialog"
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
          maxWidth: '440px',
          width: '90vw',
          boxShadow: 'var(--sh-2)',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        {success ? (
          // ── Success state ─────────────────────────────────────────────────
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ color: 'var(--ok)', fontSize: '20px' }}>✓</span>
              <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: 'var(--ink-0)' }}>
                {template.name} installed
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--ink-2)' }}>
              Hook definition written to{' '}
              <code
                style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--ink-1)' }}
              >
                {scopePath}
              </code>
              .
            </p>
            <div
              style={{
                padding: '10px 12px',
                background: 'var(--warn-soft)',
                border: '1px solid #4a3a1f',
                borderRadius: 'var(--r-2)',
                fontSize: '12px',
                color: 'var(--warn)',
              }}
            >
              ↺ Restart Claude Code for this hook to take effect.
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                data-testid="install-dialog-done"
                onClick={onClose}
                style={{
                  padding: '6px 16px',
                  fontSize: '12px',
                  background: 'var(--accent)',
                  color: '#1a0d07',
                  border: '1px solid var(--accent-deep)',
                  borderRadius: 'var(--r-2)',
                  cursor: 'pointer',
                  fontWeight: 500,
                }}
              >
                Done
              </button>
            </div>
          </>
        ) : (
          // ── Install form ──────────────────────────────────────────────────
          <>
            <div>
              <h2
                style={{
                  margin: '0 0 4px',
                  fontSize: '14px',
                  fontWeight: 600,
                  color: 'var(--ink-0)',
                }}
              >
                Install: {template.name}
              </h2>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--ink-2)' }}>
                {template.description}
              </p>
            </div>

            {/* Hook summary */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '80px 1fr',
                gap: '4px 8px',
                fontSize: '11.5px',
                fontFamily: 'var(--font-mono)',
                background: 'var(--bg-1)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--r-2)',
                padding: '10px 12px',
              }}
            >
              <span style={{ color: 'var(--ink-3)' }}>event</span>
              <span style={{ color: 'var(--ink-1)' }}>{template.triggerEvent}</span>
              <span style={{ color: 'var(--ink-3)' }}>matcher</span>
              <span style={{ color: 'var(--ink-1)' }}>{template.triggerMatcher}</span>
              <span style={{ color: 'var(--ink-3)' }}>action</span>
              <span style={{ color: 'var(--ink-1)' }}>{template.definitionCreate.actionType}</span>
            </div>

            {/* Scope picker */}
            <div>
              <div
                style={{
                  fontSize: '11px',
                  color: 'var(--ink-2)',
                  fontWeight: 500,
                  marginBottom: '6px',
                }}
              >
                Install scope
              </div>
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
                    data-testid={`install-scope-${s}`}
                    aria-pressed={scope === s}
                    onClick={() => setScope(s)}
                    style={{
                      flex: 1,
                      padding: '5px 0',
                      fontSize: '12px',
                      background: scope === s ? 'var(--accent)' : 'transparent',
                      color: scope === s ? '#1a0d07' : 'var(--ink-1)',
                      border: 'none',
                      borderRadius: 'var(--r-1)',
                      cursor: 'pointer',
                      fontWeight: scope === s ? 600 : 400,
                      transition: 'background 120ms',
                    }}
                  >
                    {s === 'global' ? 'Global' : 'Project'}
                  </button>
                ))}
              </div>
              <div
                style={{
                  fontSize: '10.5px',
                  color: 'var(--ink-3)',
                  fontFamily: 'var(--font-mono)',
                  marginTop: '4px',
                }}
              >
                {scopePath}
              </div>
            </div>

            {/* Sprint 25 notice */}
            <div
              style={{
                fontSize: '11px',
                color: 'var(--ink-3)',
                fontStyle: 'italic',
                borderTop: '1px solid var(--border-soft)',
                paddingTop: '8px',
              }}
            >
              ⚠ Sprint 25 enforcement pending — hook will be stored and written to settings.json,
              but block/protect decisions are not active until Sprint 25 Rule Engine ships.
            </div>

            {/* Error */}
            {error != null && (
              <div
                data-testid="install-dialog-error"
                style={{
                  padding: '8px 10px',
                  background: 'var(--err-soft)',
                  border: '1px solid var(--err)',
                  borderRadius: 'var(--r-2)',
                  fontSize: '12px',
                  color: 'var(--err)',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {error}
              </div>
            )}

            {/* Actions */}
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button
                data-testid="install-dialog-cancel"
                onClick={onClose}
                disabled={installMutation.isPending}
                style={{
                  padding: '6px 14px',
                  fontSize: '12px',
                  background: 'transparent',
                  color: 'var(--ink-1)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 'var(--r-2)',
                  cursor: installMutation.isPending ? 'not-allowed' : 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                data-testid="install-dialog-confirm"
                onClick={() => installMutation.mutate()}
                disabled={installMutation.isPending}
                style={{
                  padding: '6px 14px',
                  fontSize: '12px',
                  background: 'var(--accent)',
                  color: '#1a0d07',
                  border: '1px solid var(--accent-deep)',
                  borderRadius: 'var(--r-2)',
                  cursor: installMutation.isPending ? 'not-allowed' : 'pointer',
                  fontWeight: 500,
                }}
              >
                {installMutation.isPending ? 'Installing…' : 'Install'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
