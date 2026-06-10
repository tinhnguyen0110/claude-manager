/**
 * SettingsJsonViewer — collapsible read-only view of settings.json hooks section (Sprint 9 T9-6).
 *
 * - Default: collapsed
 * - Scope toggle: User (Global, ~/.claude/settings.json) / Project (.claude/settings.json)
 *   Uses SettingsScope ('user'|'project') — existing ScopeToggle convention.
 * - Shows hooks section ONLY (extracted from known.hooks ?? unknownFields.hooks)
 * - Syntax-colored via JsonPreview primitive
 * - Actions: Copy (clipboard), Open in editor (via BE endpoint TBD — shows path for now)
 * - Refreshes on SSE settings.changed (wired in parent Hooks.tsx)
 * - Security: never shows full settings (no tokens, no apiKeyHelper)
 *
 * Note on hooks location in settings: the hooks field is written by hooks-mgmt.ts
 * via writeSettingsJson(scope, { known: { hooks: ... } }). On read, it may appear
 * in known.hooks (if schema extended) or unknownFields.hooks. We check both.
 */
import { useCallback, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { client, CcmOfflineError } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { JsonPreview } from '../../components/JsonPreview'

type ViewerScope = 'user' | 'project'

const SCOPE_PATH: Record<ViewerScope, string> = {
  user: '~/.claude/settings.json',
  project: '.claude/settings.json',
}

export interface SettingsJsonViewerProps {
  /** Called on scope change so parent can sync drift scope */
  onScopeChange?: (scope: ViewerScope) => void
  /** Ref forwarded by parent for scrollIntoView (View settings.json button) */
  scrollRef?: React.RefObject<HTMLDivElement>
  'data-testid'?: string
}

export function SettingsJsonViewer({
  onScopeChange,
  scrollRef,
  'data-testid': testId,
}: SettingsJsonViewerProps) {
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState<ViewerScope>('user')
  const [copyDone, setCopyDone] = useState(false)
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const { data, isLoading, error } = useQuery({
    queryKey: qk.hooks.viewer(scope),
    queryFn: async () => {
      const env = await client.settings.get(scope)
      return env.data
    },
    enabled: open, // only fetch when expanded
  })

  // Extract hooks section only — check known.hooks first, then unknownFields.hooks
  const hooksSection =
    (data?.known as Record<string, unknown> | undefined)?.hooks ??
    data?.unknownFields['hooks'] ??
    null

  const isOffline = error instanceof CcmOfflineError
  const settingsPath = data?.path ?? SCOPE_PATH[scope]

  const handleScopeChange = (s: ViewerScope) => {
    setScope(s)
    onScopeChange?.(s)
  }

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(hooksSection, null, 2))
      setCopyDone(true)
      if (copyTimer.current != null) clearTimeout(copyTimer.current)
      copyTimer.current = setTimeout(() => setCopyDone(false), 2000)
    } catch {
      // Clipboard API not available
    }
  }, [hooksSection])

  return (
    <div
      ref={scrollRef}
      data-testid={testId ?? 'settings-json-viewer'}
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        overflow: 'hidden',
        marginTop: '14px',
      }}
    >
      {/* Collapsible header — split into toggle button + scope controls to avoid nested-interactive */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: open ? '1px solid var(--border)' : 'none',
          gap: '10px',
        }}
      >
        {/* Left: collapse toggle (button) */}
        <button
          data-testid="settings-viewer-toggle"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="settings-viewer-body"
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 14px',
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <span
            style={{
              display: 'inline-block',
              transform: open ? 'rotate(90deg)' : 'none',
              transition: 'transform 200ms',
              fontSize: '12px',
              color: 'var(--ink-3)',
            }}
          >
            ▶
          </span>
          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ink-0)' }}>
            settings.json · hooks section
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
            readonly
          </span>
        </button>

        {/* Right: scope toggle (separate from the collapse button to avoid nested-interactive) */}
        <div
          style={{
            display: 'flex',
            gap: '2px',
            alignItems: 'center',
            paddingRight: '14px',
            flexShrink: 0,
          }}
        >
          {(['user', 'project'] as ViewerScope[]).map((s) => (
            <button
              key={s}
              data-testid={`viewer-scope-${s}`}
              aria-pressed={scope === s}
              onClick={() => handleScopeChange(s)}
              style={{
                padding: '3px 10px',
                fontSize: '10.5px',
                background: scope === s ? 'var(--accent)' : 'transparent',
                color: scope === s ? '#1a0d07' : 'var(--ink-2)',
                border: `1px solid ${scope === s ? 'var(--accent-deep)' : 'var(--border-strong)'}`,
                borderRadius: 'var(--r-1)',
                cursor: 'pointer',
                fontWeight: scope === s ? 600 : 400,
              }}
            >
              {s === 'user' ? 'Global' : 'Project'}
            </button>
          ))}
          <span
            style={{
              fontSize: '10px',
              color: 'var(--ink-3)',
              fontFamily: 'var(--font-mono)',
              marginLeft: '6px',
            }}
          >
            {SCOPE_PATH[scope]}
          </span>
        </div>
      </div>

      {/* Body */}
      {open && (
        <div
          id="settings-viewer-body"
          data-testid="settings-viewer-body"
          style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '10px' }}
        >
          {isLoading ? (
            <div
              data-testid="settings-viewer-loading"
              style={{ color: 'var(--ink-3)', fontSize: '12px' }}
            >
              Loading…
            </div>
          ) : isOffline || error != null ? (
            <div
              data-testid="settings-viewer-error"
              style={{ color: 'var(--err)', fontSize: '12px', fontFamily: 'var(--font-mono)' }}
            >
              Cannot load settings — CCM is offline.
            </div>
          ) : hooksSection == null ? (
            <div
              data-testid="settings-viewer-empty"
              style={{ color: 'var(--ink-3)', fontSize: '12px', fontFamily: 'var(--font-mono)' }}
            >
              No hooks section found in <code style={{ fontSize: '11px' }}>{settingsPath}</code>.
            </div>
          ) : (
            <JsonPreview value={hooksSection} data-testid="settings-viewer-json" maxLines={80} />
          )}

          {/* Footer */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              borderTop: '1px solid var(--border-soft)',
              paddingTop: '8px',
            }}
          >
            {settingsPath != null && (
              <span
                style={{
                  fontSize: '10.5px',
                  color: 'var(--ink-3)',
                  fontFamily: 'var(--font-mono)',
                  flex: 1,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {settingsPath}
              </span>
            )}
            <span style={{ fontSize: '11px', color: 'var(--ink-3)', flex: 1 }}>
              Updates live as you toggle hooks · restart Claude Code to apply
            </span>
            <button
              data-testid="settings-viewer-copy"
              onClick={() => void handleCopy()}
              disabled={hooksSection == null}
              style={{
                padding: '3px 8px',
                fontSize: '11px',
                background: copyDone ? 'var(--ok-soft)' : 'var(--bg-3)',
                color: copyDone ? 'var(--ok)' : 'var(--ink-1)',
                border: `1px solid ${copyDone ? '#2a4a2c' : 'var(--border-strong)'}`,
                borderRadius: 'var(--r-2)',
                cursor: hooksSection == null ? 'not-allowed' : 'pointer',
                transition: 'all 120ms',
              }}
            >
              {copyDone ? '✓ Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
