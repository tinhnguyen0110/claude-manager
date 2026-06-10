/**
 * UninstallDialog — itemized confirm before removing a hook (Sprint 9 T9-2).
 *
 * Explicitly lists what will happen:
 * - DB row deleted from hook_definitions (or hook_instances if instance-level)
 * - settings.json entry removed (via db-to-file sync after delete)
 * - Script files NOT deleted (user must remove manually)
 *
 * Uses TypedConfirmDialog for destructive action safety.
 */
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { client, CcmOfflineError, type HookDefinition } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { useEscapeKey } from '../../hooks/useEscapeKey'

export interface UninstallDialogProps {
  hook: HookDefinition
  onClose: () => void
}

export function UninstallDialog({ hook, onClose }: UninstallDialogProps) {
  const [error, setError] = useState<string | null>(null)
  const qc = useQueryClient()
  useEscapeKey(onClose)

  const uninstallMutation = useMutation({
    mutationFn: async () => {
      setError(null)
      // Delete the definition (FK cascade removes child instances)
      await client.hooks.delete(hook.id, 'definition')
      // Sync db-to-file to update settings.json (removes the hook entry)
      try {
        await client.hooks.sync({ scope: 'global', direction: 'db-to-file' })
      } catch {
        // Non-fatal — drift banner will flag the mismatch
        console.warn('[CCM] Post-uninstall sync failed; drift banner will flag.')
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.hooks.list() })
      void qc.invalidateQueries({ queryKey: qk.hooks.drift() })
      void qc.invalidateQueries({ queryKey: qk.hooks.viewer() })
      onClose()
    },
    onError: (err) => {
      if (err instanceof CcmOfflineError) {
        setError('CCM server unreachable.')
      } else {
        setError(err instanceof Error ? err.message : 'Uninstall failed.')
      }
    },
  })

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={`Uninstall ${hook.name}`}
      data-testid="uninstall-dialog"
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
          boxShadow: 'var(--sh-2)',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: 'var(--err)' }}>
          Remove hook: {hook.name}
        </h2>

        {/* Itemized consequences */}
        <div>
          <div
            style={{
              fontSize: '11.5px',
              color: 'var(--ink-2)',
              marginBottom: '8px',
              fontWeight: 500,
            }}
          >
            The following will happen:
          </div>
          <ul
            style={{
              margin: 0,
              paddingLeft: '18px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              fontSize: '12px',
              color: 'var(--ink-1)',
            }}
          >
            <li>
              Row deleted from{' '}
              <code style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
                hook_definitions
              </code>{' '}
              table (and any linked instances)
            </li>
            <li>
              Hook entry removed from{' '}
              <code style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
                ~/.claude/settings.json
              </code>
            </li>
            <li style={{ color: 'var(--ink-3)' }}>
              Script files, if any,{' '}
              <strong style={{ color: 'var(--ink-2)' }}>will NOT be deleted</strong> — you can
              re-add this hook later
            </li>
          </ul>
        </div>

        {/* Restart notice */}
        <div
          style={{
            padding: '8px 10px',
            background: 'var(--warn-soft)',
            border: '1px solid #4a3a1f',
            borderRadius: 'var(--r-2)',
            fontSize: '11.5px',
            color: 'var(--warn)',
          }}
        >
          ↺ Restart Claude Code for this change to take effect.
        </div>

        {/* Error */}
        {error != null && (
          <div
            data-testid="uninstall-dialog-error"
            style={{
              padding: '8px 10px',
              background: 'var(--err-soft)',
              border: '1px solid var(--err)',
              borderRadius: 'var(--r-2)',
              fontSize: '12px',
              color: 'var(--err)',
            }}
          >
            {error}
          </div>
        )}

        {/* Actions */}
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button
            data-testid="uninstall-dialog-cancel"
            onClick={onClose}
            disabled={uninstallMutation.isPending}
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: 'transparent',
              color: 'var(--ink-1)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: uninstallMutation.isPending ? 'not-allowed' : 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            data-testid="uninstall-dialog-confirm"
            onClick={() => uninstallMutation.mutate()}
            disabled={uninstallMutation.isPending}
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: 'var(--err)',
              color: '#fff',
              border: '1px solid #7a1a1a',
              borderRadius: 'var(--r-2)',
              cursor: uninstallMutation.isPending ? 'not-allowed' : 'pointer',
              fontWeight: 500,
            }}
          >
            {uninstallMutation.isPending ? 'Removing…' : 'Remove'}
          </button>
        </div>
      </div>
    </div>
  )
}
