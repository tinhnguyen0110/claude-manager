/**
 * ActiveHooksList — installed hooks table with status pills + filters (Sprint 9 T9-2).
 *
 * Data: GET /api/hooks → { definitions, instances }
 * Displays: joined rows (definition + instance) filtered by scope/event.
 *
 * Status pill logic (3 states — no exec telemetry until Sprint 25):
 *   off        — instance.enabled = false
 *   configured — instance.enabled = true AND drift query says in-sync (or unavailable)
 *   drift      — instance.enabled = true AND drift query says only-in-db or only-in-file
 *
 * Columns: toggle, name + status pill, event · matcher, action type, scope, installed, edit/delete
 */
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { client, CcmOfflineError, type HookDefinition, type HookInstance } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { UninstallDialog } from './UninstallDialog'
import type { HookDriftResult } from '../../api/client'

// ─── Skeleton rows (T56A-3) ───────────────────────────────────────────────────

function HookSkeletonRow() {
  return (
    <tr aria-busy="true">
      {[36, 140, 100, 80, 60, 80, 56].map((w, i) => (
        <td key={i} style={{ padding: '10px 12px', borderBottom: '1px solid var(--border-soft)' }}>
          <span
            className="skeleton"
            style={{ display: 'block', height: 14, width: w, borderRadius: 'var(--r-1)' }}
          />
        </td>
      ))}
    </tr>
  )
}

// ─── Copy command button (T56A-8) ─────────────────────────────────────────────

function CopyCommandButton({
  command,
  hookId,
}: {
  command: string | null | undefined
  hookId: string
}) {
  const [copied, setCopied] = useState(false)
  const cmd = command ?? ''
  if (!cmd) return null

  function handleCopy() {
    const feedback = () => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
    if (navigator.clipboard) {
      navigator.clipboard
        .writeText(cmd)
        .then(feedback)
        .catch(() => {
          try {
            const el = document.createElement('textarea')
            el.value = cmd
            document.body.appendChild(el)
            el.select()
            document.execCommand('copy')
            document.body.removeChild(el)
            feedback()
          } catch {
            /* skip */
          }
        })
    } else {
      try {
        const el = document.createElement('textarea')
        el.value = cmd
        document.body.appendChild(el)
        el.select()
        document.execCommand('copy')
        document.body.removeChild(el)
        feedback()
      } catch {
        /* skip */
      }
    }
  }

  return (
    <button
      data-testid={`hook-copy-command-${hookId}`}
      onClick={handleCopy}
      title={copied ? 'Copied!' : `Copy: ${cmd}`}
      style={{
        padding: '2px 6px',
        fontSize: '10.5px',
        background: copied ? 'var(--ok-soft)' : 'transparent',
        color: copied ? 'var(--ok)' : 'var(--ink-3)',
        border: `1px solid ${copied ? '#2a4a2c' : 'transparent'}`,
        borderRadius: 'var(--r-1)',
        cursor: 'pointer',
        fontFamily: 'var(--font-mono)',
        whiteSpace: 'nowrap',
      }}
    >
      {copied ? '✓' : '⎘'}
    </button>
  )
}

// ─── Types ────────────────────────────────────────────────────────────────────

type ScopeFilter = 'all' | 'global' | 'project'
type EventFilter = 'all' | 'PreToolUse' | 'PermissionRequest' | 'SessionStart'
type StatusPill = 'configured' | 'drift' | 'off'

interface HookRow {
  definition: HookDefinition
  instance: HookInstance | null
  status: StatusPill
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function computeStatus(
  inst: HookInstance | null,
  driftData: HookDriftResult | undefined,
): StatusPill {
  if (inst == null || !inst.enabled) return 'off'
  if (driftData == null) return 'configured' // optimistic when drift unavailable
  const isOnlyInDb = driftData.onlyInDb.some((d) => d.id === inst.id)
  if (isOnlyInDb) return 'drift'
  return 'configured'
}

function formatInstalled(ms: number): string {
  const d = new Date(ms)
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function StatusPillBadge({ status }: { status: StatusPill }) {
  const style: Record<StatusPill, { bg: string; border: string; text: string; label: string }> = {
    configured: { bg: 'var(--ok-soft)', border: '#2a4a2c', text: 'var(--ok)', label: 'configured' },
    drift: { bg: 'var(--warn-soft)', border: '#4a3a1f', text: 'var(--warn)', label: 'drift' },
    off: { bg: 'var(--bg-3)', border: 'var(--border)', text: 'var(--ink-3)', label: 'off' },
  }
  const s = style[status]
  const tooltipText = {
    configured: 'Present in DB and settings.json — in sync',
    drift: 'Exists in DB but missing from settings.json (or vice versa)',
    off: 'Disabled — not active in Claude Code',
  }[status]
  return (
    <span
      title={tooltipText}
      style={{
        padding: '1px 7px',
        fontSize: '10.5px',
        background: s.bg,
        border: `1px solid ${s.border}`,
        borderRadius: '999px',
        color: s.text,
        cursor: 'default',
        whiteSpace: 'nowrap',
      }}
    >
      {s.label}
    </span>
  )
}

function FilterPill({
  label,
  active,
  onClick,
}: {
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '3px 10px',
        fontSize: '11px',
        background: active ? 'var(--accent)' : 'var(--bg-3)',
        color: active ? '#1a0d07' : 'var(--ink-2)',
        border: `1px solid ${active ? 'var(--accent-deep)' : 'var(--border-strong)'}`,
        borderRadius: '999px',
        cursor: 'pointer',
        fontWeight: active ? 600 : 400,
        transition: 'background 120ms',
      }}
    >
      {label}
    </button>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export interface ActiveHooksListProps {
  driftData?: HookDriftResult
  onViewSettingsJson: () => void
  'data-testid'?: string
}

export function ActiveHooksList({
  driftData,
  onViewSettingsJson,
  'data-testid': testId,
}: ActiveHooksListProps) {
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all')
  const [eventFilter, setEventFilter] = useState<EventFilter>('all')
  const [toUninstall, setToUninstall] = useState<HookDefinition | null>(null)
  const qc = useQueryClient()
  const navigate = useNavigate()

  const { data, isLoading, isError, error } = useQuery({
    queryKey: qk.hooks.list({ scope: scopeFilter === 'all' ? undefined : scopeFilter }),
    queryFn: async () => {
      const env = await client.hooks.list(
        scopeFilter !== 'all' ? ({ scope: scopeFilter } as Record<string, string>) : undefined,
      )
      return env.data
    },
  })

  // Toggle enabled on instance
  const toggleMutation = useMutation({
    mutationFn: async ({ instId, enabled }: { instId: string; enabled: boolean }) => {
      await client.hooks.update(instId, { kind: 'instance', enabled })
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.hooks.list() })
      void qc.invalidateQueries({ queryKey: qk.hooks.drift() })
    },
  })

  const isOffline = error instanceof CcmOfflineError

  // Build joined rows
  const rows: HookRow[] = (data?.definitions ?? [])
    .filter((def) => eventFilter === 'all' || def.triggerEvent === eventFilter)
    .map((def) => {
      const inst = data?.instances.find((i) => i.definitionId === def.id) ?? null
      return { definition: def, instance: inst, status: computeStatus(inst, driftData) }
    })

  // T56A-6: Duplicate name detector — count occurrences of each name
  const nameCounts = new Map<string, number>()
  for (const def of data?.definitions ?? []) {
    nameCounts.set(def.name, (nameCounts.get(def.name) ?? 0) + 1)
  }

  return (
    <section data-testid={testId ?? 'active-hooks-list'} aria-label="Installed hooks">
      {/* Header row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '10px',
          gap: '8px',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: 'var(--ink-0)' }}>
            Installed hooks{' '}
            {data != null && (
              <span
                style={{
                  fontSize: '10.5px',
                  color: 'var(--ink-3)',
                  fontWeight: 400,
                  fontFamily: 'var(--font-mono)',
                  marginLeft: '4px',
                }}
              >
                {data.definitions.length}
              </span>
            )}
          </h2>
        </div>
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          <button
            data-testid="view-settings-json-btn"
            onClick={onViewSettingsJson}
            style={{
              padding: '4px 10px',
              fontSize: '11.5px',
              background: 'transparent',
              color: 'var(--ink-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            ↗ View settings.json
          </button>
          <button
            data-testid="new-hook-btn"
            onClick={() => void navigate('/hooks/builder')}
            style={{
              padding: '4px 10px',
              fontSize: '11.5px',
              background: 'var(--accent)',
              color: '#1a0d07',
              border: '1px solid var(--accent-deep)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            + New hook
          </button>
        </div>
      </div>

      {/* Filter pills */}
      <div style={{ display: 'flex', gap: '6px', marginBottom: '10px', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '11px', color: 'var(--ink-3)', alignSelf: 'center' }}>scope:</span>
        {(['all', 'global', 'project'] as ScopeFilter[]).map((s) => (
          <FilterPill
            key={s}
            label={s}
            active={scopeFilter === s}
            onClick={() => setScopeFilter(s)}
          />
        ))}
        <span
          style={{
            fontSize: '11px',
            color: 'var(--ink-3)',
            alignSelf: 'center',
            marginLeft: '6px',
          }}
        >
          event:
        </span>
        {(['all', 'PreToolUse', 'PermissionRequest', 'SessionStart'] as EventFilter[]).map((e) => (
          <FilterPill
            key={e}
            label={e}
            active={eventFilter === e}
            onClick={() => setEventFilter(e)}
          />
        ))}
      </div>

      {/* Table */}
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          overflow: 'hidden',
        }}
      >
        {isLoading ? (
          // T56A-3: skeleton rows replace plain "Loading…" text
          <table
            data-testid="hooks-skeleton"
            style={{ width: '100%', borderCollapse: 'collapse' }}
            aria-busy="true"
            aria-label="Loading hooks"
          >
            <tbody>
              {/* Keep active-hooks-loading for back-compat with existing tests */}
              <tr data-testid="active-hooks-loading" style={{ display: 'none' }}>
                <td />
              </tr>
              <HookSkeletonRow />
              <HookSkeletonRow />
              <HookSkeletonRow />
            </tbody>
          </table>
        ) : isOffline || isError ? (
          <div
            data-testid="active-hooks-offline"
            style={{
              padding: '24px',
              textAlign: 'center',
              color: 'var(--err)',
              fontSize: '12px',
              fontFamily: 'var(--font-mono)',
            }}
          >
            Cannot load hooks — CCM is offline.
          </div>
        ) : rows.length === 0 ? (
          // T56A-4: empty state (keep active-hooks-empty testid for test back-compat, also expose hooks-empty)
          <div
            data-testid="active-hooks-empty"
            style={{
              padding: '32px',
              textAlign: 'center',
              color: 'var(--ink-3)',
              fontSize: '12px',
            }}
          >
            <span data-testid="hooks-empty" />
            No hooks installed. Install a template from the library above.
          </div>
        ) : (
          <table
            data-testid="active-hooks-table"
            style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}
            aria-label="Installed hooks"
          >
            <thead>
              <tr>
                {['', 'Hook', 'Event · matcher', 'Action', 'Scope', 'Installed', ''].map((h, i) => (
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
                      ...(i === 0 ? { width: '36px' } : {}),
                      ...(i === 6 ? { width: '56px', textAlign: 'right' as const } : {}),
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ definition: def, instance: inst, status }) => (
                <tr
                  key={def.id}
                  data-testid={`hook-row-${def.id}`}
                  // aria-disabled marks inactive row per WCAG 2.1 SC 1.4.3 Note 2 (inactive components exempt from contrast)
                  aria-disabled={status === 'off'}
                  style={{
                    opacity: status === 'off' ? 0.55 : 1,
                    transition: 'opacity 0.2s',
                  }}
                >
                  {/* Toggle */}
                  <td
                    style={{ padding: '10px 12px', borderBottom: '1px solid var(--border-soft)' }}
                  >
                    <button
                      aria-label={`${inst?.enabled ? 'Disable' : 'Enable'} ${def.name}`}
                      aria-pressed={inst?.enabled ?? false}
                      data-testid={`hook-toggle-${def.id}`}
                      onClick={() => {
                        if (inst != null) {
                          toggleMutation.mutate({ instId: inst.id, enabled: !inst.enabled })
                        }
                      }}
                      disabled={inst == null || toggleMutation.isPending}
                      style={{
                        width: '28px',
                        height: '16px',
                        borderRadius: '999px',
                        background: inst?.enabled ? 'var(--ok)' : 'var(--bg-4)',
                        border: 'none',
                        cursor: inst == null ? 'default' : 'pointer',
                        position: 'relative',
                        transition: 'background 200ms',
                        flexShrink: 0,
                        padding: 0,
                      }}
                    >
                      <span
                        style={{
                          position: 'absolute',
                          top: '2px',
                          left: inst?.enabled ? '14px' : '2px',
                          width: '12px',
                          height: '12px',
                          borderRadius: '50%',
                          background: '#fff',
                          transition: 'left 200ms',
                          display: 'block',
                        }}
                      />
                    </button>
                  </td>

                  {/* Name + status */}
                  <td
                    style={{ padding: '10px 12px', borderBottom: '1px solid var(--border-soft)' }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ fontWeight: 500, color: 'var(--ink-0)' }}>{def.name}</span>
                      <StatusPillBadge status={status} />
                      {/* T56A-6: Duplicate name warning badge */}
                      {(nameCounts.get(def.name) ?? 1) > 1 && (
                        <span
                          data-testid="hook-duplicate"
                          title={`${nameCounts.get(def.name)} definitions share this name`}
                          style={{
                            padding: '1px 6px',
                            fontSize: '10px',
                            background: 'var(--warn-soft)',
                            border: '1px solid #4a3a1f',
                            borderRadius: '999px',
                            color: 'var(--warn)',
                            fontFamily: 'var(--font-mono)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          ⚠ Duplicate (×{nameCounts.get(def.name)})
                        </span>
                      )}
                    </div>
                    {def.description != null && (
                      <div
                        style={{
                          fontSize: '11px',
                          color: 'var(--ink-3)',
                          marginTop: '2px',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        {def.description}
                      </div>
                    )}
                  </td>

                  {/* Event · matcher */}
                  <td
                    style={{ padding: '10px 12px', borderBottom: '1px solid var(--border-soft)' }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <span
                        style={{
                          padding: '1px 7px',
                          fontSize: '10.5px',
                          background: 'var(--bg-3)',
                          border: '1px solid var(--border)',
                          borderRadius: '999px',
                          color: 'var(--ink-1)',
                          alignSelf: 'flex-start',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        {def.triggerEvent}
                      </span>
                      <span
                        style={{
                          fontSize: '10.5px',
                          color: 'var(--ink-3)',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        {def.triggerMatcher ?? '.*'}
                      </span>
                    </div>
                  </td>

                  {/* Action type */}
                  <td
                    style={{
                      padding: '10px 12px',
                      borderBottom: '1px solid var(--border-soft)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '11px',
                      color: 'var(--ink-2)',
                    }}
                  >
                    {def.actionType}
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
                    {inst?.scope ?? '—'}
                  </td>

                  {/* Installed date */}
                  <td
                    style={{
                      padding: '10px 12px',
                      borderBottom: '1px solid var(--border-soft)',
                      fontSize: '11px',
                      color: 'var(--ink-3)',
                    }}
                  >
                    {inst != null ? formatInstalled(inst.installedAt) : '—'}
                  </td>

                  {/* Actions */}
                  <td
                    style={{
                      padding: '10px 12px',
                      borderBottom: '1px solid var(--border-soft)',
                      textAlign: 'right',
                    }}
                  >
                    {/* T56A-8: Copy command button */}
                    <CopyCommandButton command={def.payloadTemplate} hookId={def.id} />
                    <button
                      data-testid={`hook-delete-${def.id}`}
                      aria-label={`Remove ${def.name}`}
                      onClick={() => setToUninstall(def)}
                      style={{
                        padding: '2px 6px',
                        fontSize: '11px',
                        background: 'transparent',
                        color: 'var(--err)',
                        border: '1px solid transparent',
                        borderRadius: 'var(--r-1)',
                        cursor: 'pointer',
                      }}
                      onMouseEnter={(e) => {
                        ;(e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--err)'
                      }}
                      onMouseLeave={(e) => {
                        ;(e.currentTarget as HTMLButtonElement).style.borderColor = 'transparent'
                      }}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Uninstall dialog */}
      {toUninstall != null && (
        <UninstallDialog hook={toUninstall} onClose={() => setToUninstall(null)} />
      )}
    </section>
  )
}
