/**
 * DriftBanner — sync status between DB hook_instances and settings.json (Sprint 9 T9-4).
 *
 * States:
 *   loading   — drift query in-flight (subtle pulse)
 *   in-sync   — green banner: "X hooks reconciled, last check Ns ago"
 *   out-of-sync — amber banner + [View diff] [Sync now] buttons
 *   error     — drift endpoint unavailable (neutral, non-blocking)
 *
 * Refresh triggers: SSE settings.changed + user sync action completion.
 * Diff modal: side-by-side DB vs file entries, per-row classification.
 * Sync dialog: direction picker (db-to-file / file-to-db) + destructive confirm.
 */
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import {
  client,
  CcmApiError,
  type HookDriftResult,
  type HookDriftEntry,
  type HookInstance,
} from '../../api/client'
import { qk } from '../../lib/queryClient'

type HookScope = 'global' | 'project'

// ─── Diff modal ───────────────────────────────────────────────────────────────

function DiffModal({ drift, onClose }: { drift: HookDriftResult; onClose: () => void }) {
  useEscapeKey(onClose)
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hook drift diff"
      data-testid="drift-diff-modal"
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
          maxWidth: '600px',
          width: '92vw',
          maxHeight: '80vh',
          overflow: 'auto',
          boxShadow: 'var(--sh-2)',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: 'var(--ink-0)' }}>
            Drift diff
          </h2>
          <button
            onClick={onClose}
            aria-label="Close diff"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--ink-3)',
              cursor: 'pointer',
              fontSize: '16px',
            }}
          >
            ✕
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
          {/* DB side */}
          <div>
            <div
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--ink-2)',
                marginBottom: '6px',
                textTransform: 'uppercase',
                letterSpacing: '.05em',
              }}
            >
              Database (hook_instances)
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {drift.inBoth.map(({ db }: { db: HookInstance }) => (
                <DriftRow key={db.id} label={db.id.slice(0, 20)} state="matched" />
              ))}
              {drift.onlyInDb.map((db: HookInstance) => (
                <DriftRow key={db.id} label={db.id.slice(0, 20)} state="only-here" />
              ))}
              {drift.onlyInFile.map((f: HookDriftEntry) => (
                <DriftRow key={`file-${f.triggerEvent}`} label="—" state="missing" />
              ))}
            </div>
          </div>

          {/* File side */}
          <div>
            <div
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--ink-2)',
                marginBottom: '6px',
                textTransform: 'uppercase',
                letterSpacing: '.05em',
              }}
            >
              settings.json
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {drift.inBoth.map(({ file }: { file: HookDriftEntry }) => (
                <DriftRow
                  key={`file-${file.triggerEvent}`}
                  label={`${file.triggerEvent} ${file.matcher}`}
                  state="matched"
                />
              ))}
              {drift.onlyInDb.map((_db: HookInstance, i: number) => (
                <DriftRow key={`missing-${i}`} label="—" state="missing" />
              ))}
              {drift.onlyInFile.map((f: HookDriftEntry) => (
                <DriftRow
                  key={`${f.triggerEvent}-${f.command}`}
                  label={`${f.triggerEvent} ${f.matcher}`}
                  state="only-here"
                />
              ))}
            </div>
          </div>
        </div>

        <div
          style={{
            fontSize: '11px',
            color: 'var(--ink-3)',
            borderTop: '1px solid var(--border)',
            paddingTop: '8px',
          }}
        >
          <span style={{ color: 'var(--ok)', marginRight: '12px' }}>● matched</span>
          <span style={{ color: 'var(--err)', marginRight: '12px' }}>● only here</span>
          <span style={{ color: 'var(--ink-3)' }}>● missing</span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            onClick={onClose}
            style={{
              padding: '5px 14px',
              fontSize: '12px',
              background: 'var(--bg-3)',
              color: 'var(--ink-1)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

function DriftRow({ label, state }: { label: string; state: 'matched' | 'only-here' | 'missing' }) {
  const colors = {
    matched: { bg: 'var(--ok-soft)', text: 'var(--ok)', border: '#2a4a2c' },
    'only-here': { bg: 'var(--err-soft)', text: 'var(--err)', border: '#4a262a' },
    missing: { bg: 'var(--bg-3)', text: 'var(--ink-3)', border: 'var(--border)' },
  }[state]
  return (
    <div
      style={{
        padding: '5px 8px',
        background: colors.bg,
        border: `1px solid ${colors.border}`,
        borderRadius: 'var(--r-1)',
        fontSize: '11px',
        fontFamily: 'var(--font-mono)',
        color: colors.text,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </div>
  )
}

// ─── Sync direction dialog ────────────────────────────────────────────────────

function SyncDialog({
  scope,
  onClose,
  onDone,
}: {
  scope: HookScope
  onClose: () => void
  onDone: () => void
}) {
  const [direction, setDirection] = useState<'db-to-file' | 'file-to-db'>('db-to-file')
  const [error, setError] = useState<string | null>(null)
  const qc = useQueryClient()
  useEscapeKey(onClose)

  const syncMutation = useMutation({
    mutationFn: async () => {
      setError(null)
      await client.hooks.sync({ scope, direction })
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.hooks.list() })
      void qc.invalidateQueries({ queryKey: qk.hooks.drift() })
      void qc.invalidateQueries({ queryKey: qk.hooks.viewer() })
      onDone()
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Sync failed.')
    },
  })

  const descriptions = {
    'db-to-file': {
      label: 'DB → file',
      desc: 'Write database hook state to settings.json (preserves unknown keys). Recommended.',
    },
    'file-to-db': {
      label: 'File → DB',
      desc: 'Rebuild database hook_instances from settings.json. Backs up settings.json first.',
      warning: 'All existing DB instances for this scope will be deleted and rebuilt.',
    },
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sync hooks"
      data-testid="sync-dialog"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9100,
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
        <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Sync hooks</h2>

        {/* Direction picker */}
        <div>
          <div
            style={{
              fontSize: '11.5px',
              color: 'var(--ink-2)',
              fontWeight: 500,
              marginBottom: '8px',
            }}
          >
            Sync direction
          </div>
          {(['db-to-file', 'file-to-db'] as const).map((d) => {
            const info = descriptions[d]
            return (
              <label
                key={d}
                data-testid={`sync-direction-${d}`}
                style={{
                  display: 'flex',
                  gap: '10px',
                  padding: '10px 12px',
                  marginBottom: '6px',
                  background: direction === d ? 'var(--bg-3)' : 'var(--bg-1)',
                  border: `1px solid ${direction === d ? 'var(--accent-line, var(--border-strong))' : 'var(--border)'}`,
                  borderRadius: 'var(--r-2)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="sync-direction"
                  value={d}
                  checked={direction === d}
                  onChange={() => setDirection(d)}
                  style={{ marginTop: '1px' }}
                />
                <div>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ink-0)' }}>
                    {info.label}
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--ink-2)', marginTop: '2px' }}>
                    {info.desc}
                  </div>
                  {'warning' in info && (
                    <div style={{ fontSize: '11px', color: 'var(--warn)', marginTop: '4px' }}>
                      ⚠ {info.warning}
                    </div>
                  )}
                </div>
              </label>
            )
          })}
        </div>

        {error != null && (
          <div
            data-testid="sync-dialog-error"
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

        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button
            onClick={onClose}
            disabled={syncMutation.isPending}
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: 'transparent',
              color: 'var(--ink-1)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: syncMutation.isPending ? 'not-allowed' : 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            data-testid="sync-dialog-confirm"
            onClick={() => syncMutation.mutate()}
            disabled={syncMutation.isPending}
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: direction === 'file-to-db' ? 'var(--warn)' : 'var(--accent)',
              color: direction === 'file-to-db' ? '#1a0a00' : '#1a0d07',
              border: `1px solid ${direction === 'file-to-db' ? '#7a5000' : 'var(--accent-deep)'}`,
              borderRadius: 'var(--r-2)',
              cursor: syncMutation.isPending ? 'not-allowed' : 'pointer',
              fontWeight: 500,
            }}
          >
            {syncMutation.isPending ? 'Syncing…' : 'Sync now'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Main banner ──────────────────────────────────────────────────────────────

export interface DriftBannerProps {
  scope: HookScope
  /** Pass-through callback to parent for sharing drift data with ActiveHooksList */
  onDriftData?: (data: HookDriftResult | undefined) => void
  'data-testid'?: string
}

export function DriftBanner({ scope, onDriftData, 'data-testid': testId }: DriftBannerProps) {
  const [showDiff, setShowDiff] = useState(false)
  const [showSync, setShowSync] = useState(false)

  const { data, isLoading, error, dataUpdatedAt } = useQuery({
    queryKey: qk.hooks.drift(scope),
    queryFn: async () => {
      const env = await client.hooks.drift(scope)
      onDriftData?.(env.data)
      return env.data
    },
    // No retry override — use QC default (retry: 1 in production, retry: false in tests).
    // Drift endpoint may not be available if BE T9-3 not yet deployed — error state handles this.
  })

  const isApiError =
    error instanceof CcmApiError || (error instanceof Error && error.message.includes('not found'))

  const secAgo = dataUpdatedAt > 0 ? Math.round((Date.now() - dataUpdatedAt) / 1000) : null

  // Error state — endpoint not available yet (graceful degradation)
  if (isApiError || (error != null && !isLoading)) {
    return (
      <div
        data-testid={testId ?? 'drift-banner'}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '6px 12px',
          marginBottom: '12px',
          background: 'var(--bg-2)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          fontSize: '11.5px',
          color: 'var(--ink-3)',
        }}
      >
        <span>⚬</span>
        <span>Drift status unavailable — sync endpoint pending.</span>
      </div>
    )
  }

  // Loading
  if (isLoading || data == null) {
    return (
      <div
        data-testid={testId ?? 'drift-banner'}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '6px 12px',
          marginBottom: '12px',
          background: 'var(--bg-2)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          fontSize: '11.5px',
          color: 'var(--ink-3)',
        }}
      >
        Checking drift…
      </div>
    )
  }

  // In sync
  if (data.inSync) {
    return (
      <div
        data-testid={testId ?? 'drift-banner'}
        data-testid-state="in-sync"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '6px 12px',
          marginBottom: '12px',
          background: 'var(--ok-soft)',
          border: '1px solid #2a4a2c',
          borderRadius: 'var(--r-3)',
          fontSize: '11.5px',
          color: 'var(--ok)',
        }}
      >
        <span>✓</span>
        <span>
          In sync with settings.json
          {secAgo != null && ` · last checked ${secAgo}s ago`}
          {` · ${data.inBoth.length} hook${data.inBoth.length !== 1 ? 's' : ''} reconciled`}
        </span>
      </div>
    )
  }

  // Out of sync
  return (
    <>
      <div
        data-testid={testId ?? 'drift-banner'}
        data-testid-state="out-of-sync"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          padding: '10px 14px',
          marginBottom: '12px',
          background: 'var(--warn-soft)',
          border: '1px solid #4a3a1f',
          borderRadius: 'var(--r-3)',
        }}
      >
        <span style={{ fontSize: '16px' }}>⚠</span>
        <div style={{ flex: 1, fontSize: '12px' }}>
          <b style={{ color: 'var(--warn)' }}>Out of sync</b>
          <span style={{ color: 'var(--ink-1)' }}>
            {' '}
            — settings.json was edited outside CCM.
            {data.onlyInDb.length > 0 &&
              ` DB has ${data.onlyInDb.length} hook${data.onlyInDb.length !== 1 ? 's' : ''} not in file.`}
            {data.onlyInFile.length > 0 &&
              ` File has ${data.onlyInFile.length} hook${data.onlyInFile.length !== 1 ? 's' : ''} not in DB.`}
          </span>
        </div>
        <button
          data-testid="drift-view-diff-btn"
          onClick={() => setShowDiff(true)}
          style={{
            padding: '4px 10px',
            fontSize: '11.5px',
            background: 'transparent',
            color: 'var(--warn)',
            border: '1px solid #4a3a1f',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          View diff
        </button>
        <button
          data-testid="drift-sync-now-btn"
          data-testid-alias="drift-sync-button"
          onClick={() => setShowSync(true)}
          style={{
            padding: '4px 10px',
            fontSize: '11.5px',
            background: 'var(--warn)',
            color: '#1a0a00',
            border: '1px solid #7a5000',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
            fontWeight: 600,
            whiteSpace: 'nowrap',
          }}
        >
          Sync now
        </button>
      </div>

      {showDiff && <DiffModal drift={data} onClose={() => setShowDiff(false)} />}
      {showSync && (
        <SyncDialog
          scope={scope}
          onClose={() => setShowSync(false)}
          onDone={() => setShowSync(false)}
        />
      )}
    </>
  )
}
