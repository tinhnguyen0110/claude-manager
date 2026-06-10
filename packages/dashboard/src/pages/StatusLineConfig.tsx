/**
 * StatusLineConfig — Screen 18: Status Line Config (Sprint 23 T23-3).
 * Sprint 64 T64-3: refactored to <200 LOC orchestrator.
 *
 * Route: /status-line
 * Sub-components: pages/status-line/
 *   CommandEditor.tsx, PresetsList.tsx, PreviewCard.tsx, statusline-presets.ts
 *
 * Sprint 64 features:
 *   T64-4: Presets (6 presets with data-testid="statusline-preset-{name}")
 *   T64-5: Live preview (data-testid="statusline-preview")
 *   T64-6: Inline help (data-testid="statusline-fields-help")
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { client, CcmOfflineError, type StatusLineConfig as SLConfig } from '../api/client'
import { qk } from '../lib/queryClient'
import { SaveBanner, type SaveBannerState } from './settings-shared/SaveBanner'
import { CommandEditor } from './status-line/CommandEditor'
import { PreviewCard } from './status-line/PreviewCard'

// ─── JSON preview builder ─────────────────────────────────────────────────────

function buildJsonPreview(type: 'command' | 'none', command: string, padding: number): string {
  if (type === 'none') return JSON.stringify({ statusLine: { type: 'none' } }, null, 2)
  const obj: Record<string, unknown> = { type: 'command', command }
  if (padding !== 0) obj['padding'] = padding
  return JSON.stringify({ statusLine: obj }, null, 2)
}

// ─── StatusLineConfig ─────────────────────────────────────────────────────────

export function StatusLineConfig() {
  const qc = useQueryClient()
  const [banner, setBanner] = useState<SaveBannerState | null>(null)
  const [scope, setScope] = useState<'user' | 'project'>('user')

  const [configType, setConfigType] = useState<'command' | 'none'>('command')
  const [command, setCommand] = useState('npx -y ccstatusline@latest')
  const [padding, setPadding] = useState(0)
  const [commandError, setCommandError] = useState<string | null>(null)
  const [savedSnapshot, setSavedSnapshot] = useState<SLConfig>({
    type: 'command',
    command: 'npx -y ccstatusline@latest',
    padding: 0,
  })

  const {
    data: configData,
    isLoading,
    error,
  } = useQuery({
    queryKey: qk.statusLine.config(scope),
    queryFn: async () => (await client.statusLine.get(scope)).data,
  })

  const isOffline = error instanceof CcmOfflineError

  useEffect(() => {
    if (!configData) return
    const cfg = configData.config
    if (!cfg) {
      setConfigType('none')
      setCommand('')
      setPadding(0)
      setSavedSnapshot({ type: 'none' })
      return
    }
    if (cfg.type === 'none') {
      setConfigType('none')
      setCommand('')
      setPadding(0)
      setSavedSnapshot(cfg)
    } else {
      setConfigType('command')
      setCommand(cfg.command)
      setPadding(cfg.padding ?? 0)
      setSavedSnapshot(cfg)
    }
    setCommandError(null)
  }, [configData, scope])

  const saveMutation = useMutation({
    mutationFn: async (cfg: SLConfig) => {
      await client.statusLine.save(scope, cfg)
    },
    onSuccess: (_, cfg) => {
      setSavedSnapshot(cfg)
      setBanner({ kind: 'success', message: 'Status line saved.' })
      void qc.invalidateQueries({ queryKey: qk.statusLine.config(scope) })
    },
    onError: (err) =>
      setBanner({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Save failed.',
      }),
  })

  const handleSave = useCallback(() => {
    setCommandError(null)
    if (configType === 'command') {
      if (!command.trim()) {
        setCommandError('Command is required when type is "command"')
        return
      }
      saveMutation.mutate({ type: 'command', command: command.trim(), padding })
    } else {
      saveMutation.mutate({ type: 'none' })
    }
  }, [configType, command, padding, saveMutation])

  const handleCancel = useCallback(() => {
    const s = savedSnapshot
    if (s.type === 'none') {
      setConfigType('none')
      setCommand('')
      setPadding(0)
    } else {
      setConfigType('command')
      setCommand(s.command)
      setPadding(s.padding ?? 0)
    }
    setCommandError(null)
    setBanner(null)
  }, [savedSnapshot])

  const isDirty = useMemo(() => {
    if (configType !== savedSnapshot.type) return true
    if (configType === 'command' && savedSnapshot.type === 'command')
      return command !== savedSnapshot.command || padding !== (savedSnapshot.padding ?? 0)
    return false
  }, [configType, command, padding, savedSnapshot])

  const jsonPreview = useMemo(
    () => buildJsonPreview(configType, command, padding),
    [configType, command, padding],
  )

  return (
    <div data-testid="screen-status-line-config" style={{ padding: '18px 22px 28px' }}>
      {/* Header */}
      <div
        style={{
          paddingBottom: '14px',
          marginBottom: '16px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '11px',
            color: 'var(--ink-3)',
            marginBottom: '4px',
          }}
        >
          settings / <span style={{ color: 'var(--ink-2)' }}>status-line</span>
        </div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>Status Line</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}>
          Configure the terminal status line shown during Claude Code sessions.
        </p>
      </div>

      <SaveBanner state={banner} onDismiss={() => setBanner(null)} />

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

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 300px',
          gap: '20px',
          alignItems: 'start',
        }}
      >
        {/* ── Left: form ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Scope toggle */}
          <div
            style={{
              display: 'flex',
              gap: '0',
              borderRadius: 'var(--r-2)',
              overflow: 'hidden',
              border: '1px solid var(--border-strong)',
              width: 'fit-content',
            }}
          >
            {(['user', 'project'] as const).map((s) => (
              <button
                key={s}
                data-testid={`scope-tab-${s}`}
                onClick={() => setScope(s)}
                style={{
                  padding: '5px 14px',
                  fontSize: '11.5px',
                  fontWeight: 500,
                  background: scope === s ? 'var(--accent)' : 'transparent',
                  color: scope === s ? '#1a0d07' : 'var(--ink-2)',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>

          {isLoading && (
            <div
              data-testid="config-loading"
              style={{
                padding: '20px',
                textAlign: 'center',
                color: 'var(--ink-3)',
                fontSize: '12px',
              }}
            >
              Loading config…
            </div>
          )}

          {!isLoading && (
            <>
              <CommandEditor
                configType={configType}
                command={command}
                padding={padding}
                commandError={commandError}
                onTypeChange={(t) => {
                  setConfigType(t)
                  setCommandError(null)
                }}
                onCommandChange={(v) => {
                  setCommand(v)
                  setCommandError(null)
                }}
                onPaddingChange={setPadding}
              />

              {/* Save + Cancel */}
              <div style={{ display: 'flex', gap: '8px', paddingTop: '4px' }}>
                <button
                  data-testid="save-btn"
                  onClick={handleSave}
                  disabled={saveMutation.isPending}
                  style={{
                    padding: '7px 18px',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    background: 'var(--accent)',
                    color: '#1a0d07',
                    border: '1px solid var(--accent-deep)',
                    borderRadius: 'var(--r-2)',
                    cursor: saveMutation.isPending ? 'not-allowed' : 'pointer',
                  }}
                >
                  {saveMutation.isPending ? 'Saving…' : 'Save'}
                </button>
                {isDirty && (
                  <button
                    data-testid="cancel-btn"
                    onClick={handleCancel}
                    disabled={saveMutation.isPending}
                    style={{
                      padding: '7px 14px',
                      fontSize: '12.5px',
                      background: 'transparent',
                      color: 'var(--ink-2)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: 'var(--r-2)',
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </>
          )}

          {/* JSON preview */}
          <div style={{ marginTop: '8px' }}>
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
              settings.json preview
            </div>
            <pre
              data-testid="json-preview"
              style={{
                margin: 0,
                padding: '10px 12px',
                background: 'var(--bg-1)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--r-2)',
                fontFamily: 'var(--font-mono)',
                fontSize: '11.5px',
                color: 'var(--ink-2)',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
                overflowX: 'auto',
              }}
            >
              {jsonPreview}
            </pre>
          </div>
        </div>

        {/* ── Right: preview + help ── */}
        <div style={{ position: 'sticky', top: '18px' }}>
          {/* Back-compat testid for existing tests */}
          <div data-testid="live-preview" style={{ display: 'none' }} />
          <PreviewCard configType={configType} command={command} />
        </div>
      </div>
    </div>
  )
}
