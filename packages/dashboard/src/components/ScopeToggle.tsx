/**
 * ScopeToggle — settings scope selector (user / project / local).
 *
 * CRITICAL: Uses 'user' scope identifier, NOT 'global'.
 * Sprint 4 established 'user' as canonical (matches Claude Code CLI + OpenAPI SettingsScope).
 * Using 'global' here would break the API contract.
 *
 * Features:
 * - Scope selector: switches the active scope
 * - Promote (User → Project): copies current user value to project scope
 * - Demote (Project → User): copies current project value to user scope
 * - Conflict modal: if destination already has a value, shows a diff + confirm
 * - Disabled state when user lacks permission
 * - Per-scope loading skeleton
 */

import { useState, type ReactNode } from 'react'

// ─── Types ────────────────────────────────────────────────────────────────────

/** Settings scopes. 'user' is canonical — do NOT use 'global'. */
export type Scope = 'user' | 'project' | 'local'

export interface ScopeToggleProps {
  /** Currently active scope */
  value: Scope
  /** Called when user switches scope */
  onChange: (scope: Scope) => void
  /** Called to promote user scope value → project scope */
  onPromote?: (opts: { userValue: unknown; projectValue: unknown }) => void
  /** Called to demote project scope value → user scope */
  onDemote?: (opts: { projectValue: unknown; userValue: unknown }) => void
  /** Current values per scope (used for conflict detection in promote/demote) */
  scopeValues?: Partial<Record<Scope, unknown>>
  /** Which scopes are loading (shows skeleton) */
  loading?: Partial<Record<Scope, boolean>>
  /** Disable scope changes (e.g. insufficient permissions) */
  disabled?: boolean
  'data-testid'?: string
}

// ─── Scope label map ──────────────────────────────────────────────────────────

const SCOPE_LABELS: Record<Scope, string> = {
  user: 'User',
  project: 'Project',
  local: 'Local',
}

const SCOPE_DESCRIPTION: Record<Scope, string> = {
  user: '~/.claude/settings.json',
  project: '.claude/settings.json',
  local: '.claude/settings.local.json',
}

const SCOPES: Scope[] = ['user', 'project', 'local']

// ─── Conflict modal ───────────────────────────────────────────────────────────

interface ConflictModalProps {
  direction: 'promote' | 'demote'
  sourceLabel: string
  destLabel: string
  sourceValue: unknown
  destValue: unknown
  onConfirm: () => void
  onCancel: () => void
}

function ConflictModal({
  direction,
  sourceLabel,
  destLabel,
  sourceValue,
  destValue,
  onConfirm,
  onCancel,
}: ConflictModalProps) {
  const action = direction === 'promote' ? 'Promote' : 'Demote'
  const destHasValue = destValue !== undefined && destValue !== null

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={`Confirm ${action}`}
      data-testid="scope-conflict-modal"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.5)',
      }}
    >
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--r-3)',
          padding: '20px',
          maxWidth: '480px',
          width: '90vw',
          boxShadow: 'var(--sh-2)',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: 'var(--ink-0)' }}>
          {action}: {sourceLabel} → {destLabel}
        </h2>

        {destHasValue ? (
          <p
            style={{
              margin: 0,
              fontSize: '12px',
              color: 'var(--warn)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            ⚠ {destLabel} already has a value. It will be overwritten with the {sourceLabel} value.
          </p>
        ) : (
          <p style={{ margin: 0, fontSize: '12px', color: 'var(--ink-2)' }}>
            Copy {sourceLabel} scope value to {destLabel} scope.
          </p>
        )}

        {/* Diff preview */}
        <div style={{ display: 'flex', gap: '8px', flexDirection: 'column' }}>
          <div
            style={{ fontSize: '10.5px', color: 'var(--ink-3)', fontFamily: 'var(--font-mono)' }}
          >
            {sourceLabel} → {destLabel}
          </div>
          <div
            style={{
              background: 'var(--bg-0)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
              padding: '6px 8px',
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              color: 'var(--ok)',
            }}
          >
            + {JSON.stringify(sourceValue, null, 2)}
          </div>
          {destHasValue && (
            <div
              style={{
                background: 'var(--bg-0)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--r-2)',
                padding: '6px 8px',
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                color: 'var(--err)',
              }}
            >
              - {JSON.stringify(destValue, null, 2)}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button
            onClick={onCancel}
            data-testid="scope-conflict-cancel"
            style={{
              padding: '5px 12px',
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
            onClick={onConfirm}
            data-testid="scope-conflict-confirm"
            style={{
              padding: '5px 12px',
              fontSize: '12px',
              background: 'var(--accent)',
              color: '#1a0d07',
              border: '1px solid var(--accent-deep)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              fontWeight: 500,
            }}
          >
            {action}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── ScopeToggle ─────────────────────────────────────────────────────────────

export function ScopeToggle({
  value,
  onChange,
  onPromote,
  onDemote,
  scopeValues = {},
  loading = {},
  disabled = false,
  'data-testid': testId,
}: ScopeToggleProps) {
  const [pendingAction, setPendingAction] = useState<'promote' | 'demote' | null>(null)

  const handleScopeClick = (scope: Scope) => {
    if (disabled || loading[scope]) return
    onChange(scope)
  }

  const handlePromote = () => {
    if (disabled || onPromote == null) return
    const userVal = scopeValues['user']
    const projectVal = scopeValues['project']
    const hasConflict = projectVal !== undefined && projectVal !== null
    if (hasConflict) {
      setPendingAction('promote')
    } else {
      onPromote({ userValue: userVal, projectValue: projectVal })
    }
  }

  const handleDemote = () => {
    if (disabled || onDemote == null) return
    const projectVal = scopeValues['project']
    const userVal = scopeValues['user']
    const hasConflict = userVal !== undefined && userVal !== null
    if (hasConflict) {
      setPendingAction('demote')
    } else {
      onDemote({ projectValue: projectVal, userValue: userVal })
    }
  }

  const handleConfirm = () => {
    if (pendingAction === 'promote') {
      onPromote?.({ userValue: scopeValues['user'], projectValue: scopeValues['project'] })
    } else if (pendingAction === 'demote') {
      onDemote?.({ projectValue: scopeValues['project'], userValue: scopeValues['user'] })
    }
    setPendingAction(null)
  }

  const handleCancelConfirm = () => setPendingAction(null)

  return (
    <>
      <div
        data-testid={testId}
        role="group"
        aria-label="Settings scope selector"
        style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
      >
        {/* Scope selector */}
        <div style={{ display: 'flex', gap: '2px' }}>
          {SCOPES.map((scope) => {
            const isActive = scope === value
            const isLoading = loading[scope] === true

            return (
              <button
                key={scope}
                data-testid={testId != null ? `${testId}-${scope}` : `scope-${scope}`}
                aria-pressed={isActive}
                aria-label={`${SCOPE_LABELS[scope]} scope — ${SCOPE_DESCRIPTION[scope]}`}
                disabled={disabled || isLoading}
                onClick={() => handleScopeClick(scope)}
                style={{
                  padding: '4px 10px',
                  fontSize: '11.5px',
                  background: isActive ? 'var(--accent)' : 'var(--bg-3)',
                  color: isActive ? '#1a0d07' : disabled ? 'var(--ink-3)' : 'var(--ink-1)',
                  border: `1px solid ${isActive ? 'var(--accent-deep)' : 'var(--border-strong)'}`,
                  borderRadius: 'var(--r-2)',
                  cursor: disabled || isLoading ? 'not-allowed' : 'pointer',
                  fontFamily: 'var(--font-sans)',
                  fontWeight: isActive ? 600 : 400,
                  transition: 'background 120ms',
                  minWidth: '64px',
                }}
              >
                {isLoading ? (
                  <span aria-label="loading" style={{ opacity: 0.5 }}>
                    …
                  </span>
                ) : (
                  SCOPE_LABELS[scope]
                )}
              </button>
            )
          })}
        </div>

        {/* Scope path hint */}
        <span
          data-testid={testId != null ? `${testId}-path` : 'scope-path'}
          style={{
            fontSize: '10.5px',
            color: 'var(--ink-3)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          {SCOPE_DESCRIPTION[value]}
        </span>

        {/* Promote / Demote actions */}
        {(onPromote != null || onDemote != null) && (
          <div style={{ display: 'flex', gap: '6px' }}>
            {onPromote != null && (
              <button
                data-testid={testId != null ? `${testId}-promote` : 'scope-promote'}
                onClick={handlePromote}
                disabled={disabled}
                title="Copy User scope value to Project scope"
                style={{
                  padding: '3px 8px',
                  fontSize: '11px',
                  background: 'var(--bg-3)',
                  color: disabled ? 'var(--ink-3)' : 'var(--ink-1)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 'var(--r-2)',
                  cursor: disabled ? 'not-allowed' : 'pointer',
                }}
              >
                ↑ Promote
              </button>
            )}
            {onDemote != null && (
              <button
                data-testid={testId != null ? `${testId}-demote` : 'scope-demote'}
                onClick={handleDemote}
                disabled={disabled}
                title="Copy Project scope value to User scope"
                style={{
                  padding: '3px 8px',
                  fontSize: '11px',
                  background: 'var(--bg-3)',
                  color: disabled ? 'var(--ink-3)' : 'var(--ink-1)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 'var(--r-2)',
                  cursor: disabled ? 'not-allowed' : 'pointer',
                }}
              >
                ↓ Demote
              </button>
            )}
          </div>
        )}
      </div>

      {/* Conflict modal (portal-free — renders in parent for simplicity) */}
      {pendingAction != null && (
        <ConflictModal
          direction={pendingAction}
          sourceLabel={pendingAction === 'promote' ? 'User' : 'Project'}
          destLabel={pendingAction === 'promote' ? 'Project' : 'User'}
          sourceValue={pendingAction === 'promote' ? scopeValues['user'] : scopeValues['project']}
          destValue={pendingAction === 'promote' ? scopeValues['project'] : scopeValues['user']}
          onConfirm={handleConfirm}
          onCancel={handleCancelConfirm}
        />
      )}
    </>
  )
}
