/**
 * Settings — Screen 13 (S13). Route: /ccm-config
 *
 * Sprint 8 / T_41. Surfaces server config + runtime info + danger zone.
 * Sprint 60 T60-3: refactored from 461 LOC to thin orchestrator.
 *
 * Sub-components: pages/settings/
 *   Section.tsx, KV.tsx, LogLevelToggle.tsx, DangerRow.tsx, settings-format.ts
 *
 * Sprint 60 additions:
 *   T60-4: Loading skeleton (shimmer) during fetch
 *   T60-5: Copy server URL button
 *   T60-6: Refresh button for server stats
 */
import { useState } from 'react'
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import { client, CcmOfflineError, type ServerConfig } from '../api/client'
import { qk } from '../lib/queryClient'
import { Field } from '../components/Field'
import { StatusIndicator } from '../components/StatusIndicator'
import { TypedConfirmDialog } from '../components/TypedConfirmDialog'
import { Section } from './settings/Section'
import { KV } from './settings/KV'
import { LogLevelToggle } from './settings/LogLevelToggle'
import { DangerRow } from './settings/DangerRow'
import { formatUptime, formatBytes } from './settings/settings-format'

const DEFAULT_CONFIG = {
  port: 3456,
  host: '127.0.0.1',
  logLevel: 'standard' as const,
  dataRetentionDays: 30,
}

type DangerKey = 'RESET' | 'WIPE' | 'UNINSTALL' | null

// ─── Skeleton (T60-4) ─────────────────────────────────────────────────────────

function SettingsSkeleton() {
  return (
    <div
      data-testid="settings-skeleton"
      aria-busy="true"
      style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '14px' }}
    >
      {[120, 80, 100, 60].map((w, i) => (
        <div
          key={i}
          style={{
            display: 'grid',
            gridTemplateColumns: '160px 1fr',
            gap: '8px',
            alignItems: 'center',
          }}
        >
          <span
            className="skeleton"
            style={{ display: 'block', height: 12, width: w, borderRadius: 'var(--r-1)' }}
          />
          <span
            className="skeleton"
            style={{ display: 'block', height: 12, width: w + 40, borderRadius: 'var(--r-1)' }}
          />
        </div>
      ))}
    </div>
  )
}

// ─── Copy URL button (T60-5) ──────────────────────────────────────────────────

function CopyUrlButton() {
  const [copied, setCopied] = useState(false)
  function handleCopy() {
    const url = window.location.origin
    const feedback = () => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(feedback).catch(feedback)
    } else {
      feedback()
    }
  }
  return (
    <button
      data-testid="settings-copy-url"
      onClick={handleCopy}
      title={copied ? 'Copied!' : `Copy: ${window.location.origin}`}
      style={{
        padding: '3px 8px',
        fontSize: '11px',
        background: copied ? 'var(--ok-soft)' : 'var(--bg-3)',
        color: copied ? 'var(--ok)' : 'var(--ink-2)',
        border: `1px solid ${copied ? '#2a4a2c' : 'var(--border-strong)'}`,
        borderRadius: 'var(--r-2)',
        cursor: 'pointer',
        fontFamily: 'var(--font-mono)',
        transition: 'background 0.15s',
      }}
    >
      {copied ? '✓ Copied!' : '⎘ Copy URL'}
    </button>
  )
}

// ─── Settings ─────────────────────────────────────────────────────────────────

export function Settings() {
  const qc = useQueryClient()
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: qk.config(),
    queryFn: async () => (await client.config.get()).data,
  })

  const isOffline = error instanceof CcmOfflineError

  const updateMutation = useMutation({
    mutationFn: async (update: Parameters<typeof client.config.put>[0]) => {
      return (await client.config.put(update)).data
    },
    onSuccess: (next) => {
      qc.setQueryData(qk.config(), next)
    },
  })

  const [danger, setDanger] = useState<DangerKey>(null)
  const [actionMessage, setActionMessage] = useState<string | null>(null)

  if (isOffline) {
    return (
      <div data-testid="screen-settings" style={{ padding: '18px 22px' }}>
        <h1 style={{ fontSize: '15px', margin: 0 }}>CCM Settings</h1>
        <div
          data-testid="settings-offline"
          style={{
            marginTop: '14px',
            padding: '10px 14px',
            background: 'var(--err-soft)',
            border: '1px solid var(--err)',
            borderRadius: 'var(--r-2)',
            color: 'var(--err)',
            fontSize: '12px',
          }}
        >
          CCM server unreachable. Cannot load configuration.
        </div>
      </div>
    )
  }

  if (isLoading || data == null) {
    return (
      <div data-testid="screen-settings" style={{ padding: '18px 22px' }}>
        <h1 style={{ fontSize: '15px', margin: 0 }}>CCM Settings</h1>
        {/* T60-4: skeleton replaces plain "Loading…" + back-compat testid hidden */}
        <span data-testid="settings-loading" style={{ display: 'none' }} />
        <SettingsSkeleton />
      </div>
    )
  }

  const cfg: ServerConfig = data

  return (
    <div data-testid="screen-settings" style={{ padding: '18px 22px 28px' }}>
      <h1 style={{ fontSize: '15px', margin: 0 }}>CCM Settings</h1>
      <p style={{ margin: '4px 0 18px', color: 'var(--ink-2)', fontSize: '12px' }}>
        Server configuration, runtime info, and destructive operations.
      </p>

      {/* Runtime info */}
      <Section title="Runtime" testId="section-runtime">
        {/* T60-6: Refresh button + T60-5: Copy URL */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '4px' }}>
          <button
            data-testid="settings-refresh"
            onClick={() => void refetch()}
            disabled={isFetching}
            title="Refresh server stats"
            style={{
              padding: '3px 8px',
              fontSize: '11px',
              background: 'var(--bg-3)',
              color: isFetching ? 'var(--ink-4)' : 'var(--ink-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: isFetching ? 'not-allowed' : 'pointer',
              fontFamily: 'var(--font-mono)',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            {isFetching ? '↻ Refreshing…' : '↻ Refresh'}
          </button>
          <CopyUrlButton />
        </div>

        <KV label="Version" value={`v${cfg.version}`} testId="info-version" />
        <KV label="Uptime" value={formatUptime(cfg.uptimeMs)} testId="info-uptime" />
        <KV
          label="Events / sec"
          value={cfg.eventsPerSec != null ? cfg.eventsPerSec.toFixed(2) : '—'}
          testId="info-events-per-sec"
        />
        <KV label="Memory (RSS)" value={formatBytes(cfg.memoryRssBytes)} testId="info-memory" />
        <KV
          label="Status"
          testId="info-status"
          value={<StatusIndicator status="online" label="online" compact />}
        />
      </Section>

      {/* Server config form */}
      <Section title="Server" testId="section-server">
        <Field
          label="Port"
          value={cfg.port}
          type="number"
          min={1}
          max={65535}
          mode="save-button"
          hint="TCP port the server binds to. Restart required for changes to take effect."
          onChange={(port) => updateMutation.mutate({ port: port as number })}
          data-testid="cfg-port"
        />
        <Field
          label="Host"
          value={cfg.host}
          type="text"
          mode="save-button"
          maxLength={256}
          hint="Bind interface — leave 127.0.0.1 for loopback-only (recommended)."
          onChange={(host) => updateMutation.mutate({ host: host as string })}
          data-testid="cfg-host"
        />
        <LogLevelToggle
          value={cfg.logLevel}
          onChange={(logLevel) => updateMutation.mutate({ logLevel })}
        />
        <Field
          label="Data retention (days)"
          value={cfg.dataRetentionDays}
          type="number"
          min={0}
          max={3650}
          mode="save-button"
          hint="Sessions and events older than this are deleted. 0 disables retention."
          onChange={(days) => updateMutation.mutate({ dataRetentionDays: days as number })}
          data-testid="cfg-retention"
        />
        <Field
          label="SQLite path"
          value={cfg.dbPath}
          type="text"
          mode="save-button"
          maxLength={1024}
          hint="Database file location. Restart required."
          onChange={(dbPath) => updateMutation.mutate({ dbPath: dbPath as string })}
          data-testid="cfg-db-path"
        />
      </Section>

      {/* Action feedback */}
      {actionMessage != null && (
        <div
          data-testid="settings-action-message"
          role="status"
          style={{
            marginTop: '16px',
            padding: '8px 12px',
            background: 'var(--info-soft)',
            border: '1px solid var(--info)',
            borderRadius: 'var(--r-2)',
            fontSize: '12px',
            color: 'var(--info)',
          }}
        >
          {actionMessage}
        </div>
      )}

      {/* Danger zone */}
      <Section title="Danger zone" testId="section-danger" tone="danger">
        <DangerRow
          title="Reset configuration"
          description={`Restore port ${DEFAULT_CONFIG.port}, host ${DEFAULT_CONFIG.host}, log level ${DEFAULT_CONFIG.logLevel}, ${DEFAULT_CONFIG.dataRetentionDays}-day retention.`}
          buttonLabel="Reset config"
          testId="danger-reset"
          onClick={() => setDanger('RESET')}
        />
        <DangerRow
          title="Clear all session data"
          description="Delete every session, event, task, plan, and tool call from the database. Cannot be undone."
          buttonLabel="Wipe data"
          testId="danger-wipe"
          onClick={() => setDanger('WIPE')}
        />
        <DangerRow
          title="Uninstall hooks"
          description="Remove ccm hook entries from Claude Code settings.json (user + project scope)."
          buttonLabel="Uninstall"
          testId="danger-uninstall"
          onClick={() => setDanger('UNINSTALL')}
        />
      </Section>

      {/* Typed-confirm dialogs — behavior preserved exactly */}
      <TypedConfirmDialog
        open={danger === 'RESET'}
        title="Reset server configuration"
        description={`This restores the default config (port ${DEFAULT_CONFIG.port}, host ${DEFAULT_CONFIG.host}, log level ${DEFAULT_CONFIG.logLevel}, ${DEFAULT_CONFIG.dataRetentionDays}-day retention). The change is applied immediately and persists.`}
        keyword="RESET"
        confirmLabel="Reset config"
        data-testid="confirm-reset"
        onCancel={() => setDanger(null)}
        onConfirm={() => {
          updateMutation.mutate(DEFAULT_CONFIG, {
            onSuccess: () => setActionMessage('Configuration reset to defaults.'),
          })
          setDanger(null)
        }}
      />
      <TypedConfirmDialog
        open={danger === 'WIPE'}
        title="Clear all session data"
        description="This permanently deletes every session, event, task, plan, and tool call. The database will be empty. THIS CANNOT BE UNDONE."
        keyword="WIPE"
        confirmLabel="Wipe everything"
        data-testid="confirm-wipe"
        onCancel={() => setDanger(null)}
        onConfirm={() => {
          setActionMessage(
            'Wipe is not yet available — the /api/admin/data endpoint lands in a later sprint. As a workaround, stop the server and delete the SQLite file at the path shown above.',
          )
          setDanger(null)
        }}
      />
      <TypedConfirmDialog
        open={danger === 'UNINSTALL'}
        title="Uninstall ccm hooks"
        description="Removes ccm hook entries from your Claude Code settings.json (user + project scope). Future Claude Code sessions will no longer report to ccm until you re-run `ccm init`."
        keyword="UNINSTALL"
        confirmLabel="Uninstall hooks"
        data-testid="confirm-uninstall"
        onCancel={() => setDanger(null)}
        onConfirm={() => {
          setActionMessage(
            'Uninstall from the dashboard is not yet wired — run `ccm uninstall` from your terminal to remove the hooks. Server endpoint lands in a later sprint.',
          )
          setDanger(null)
        }}
      />
    </div>
  )
}
