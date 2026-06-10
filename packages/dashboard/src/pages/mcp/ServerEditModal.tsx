/**
 * ServerEditModal — MCP server edit/create modal (Sprint 59 T59-2 extraction).
 * Sprint 59 T59-7: JSON validation — red banner + save disabled on invalid env JSON.
 */
import { useMemo, useState } from 'react'
import type { McpServerEntry, McpServerType } from '../../api/client'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import { generateJsonPreview, validateEnvJson } from './mcp-format'

export interface ServerEditModalProps {
  initial: Partial<McpServerEntry>
  isNew: boolean
  onClose: () => void
  onSave: (data: Partial<McpServerEntry>) => Promise<void>
  isSaving: boolean
  saveError: string | null
}

export function ServerEditModal({
  initial,
  isNew,
  onClose,
  onSave,
  isSaving,
  saveError,
}: ServerEditModalProps) {
  const [name, setName] = useState(initial.name ?? '')
  const [type, setType] = useState<McpServerType>(initial.type ?? 'stdio')
  const [command, setCommand] = useState(initial.command ?? '')
  const [argsRaw, setArgsRaw] = useState((initial.args ?? []).join(' '))
  const [envRaw, setEnvRaw] = useState(JSON.stringify(initial.env ?? {}, null, 2))
  const [url, setUrl] = useState(initial.url ?? '')
  const [cmdError, setCmdError] = useState<string | null>(null)
  const [urlError, setUrlError] = useState<string | null>(null)
  // T61E-7: Bearer token helper state
  const [showBearerInput, setShowBearerInput] = useState(false)
  const [bearerToken, setBearerToken] = useState('')

  useEscapeKey(onClose)

  // T59-7: JSON validation on env field
  const jsonError = useMemo(() => validateEnvJson(envRaw), [envRaw])
  const isSaveDisabled = isSaving || jsonError != null

  const jsonPreview = useMemo(() => {
    const args = argsRaw.trim() ? argsRaw.trim().split(/\s+/) : []
    let env: Record<string, string> = {}
    try {
      env = JSON.parse(envRaw)
    } catch {
      /* ignore */
    }
    return generateJsonPreview({
      type,
      ...(type === 'stdio'
        ? {
            ...(command ? { command } : {}),
            ...(args.length > 0 ? { args } : {}),
            ...(Object.keys(env).length > 0 ? { env } : {}),
          }
        : { ...(url ? { url } : {}) }),
    })
  }, [type, command, argsRaw, envRaw, url])

  const handleSave = async () => {
    setCmdError(null)
    setUrlError(null)
    if (jsonError) return
    if (type === 'stdio' && !command.trim()) {
      setCmdError('Command is required for stdio type')
      return
    }
    if ((type === 'http' || type === 'sse') && !url.trim()) {
      setUrlError('URL is required for http/sse type')
      return
    }
    const args = argsRaw.trim() ? argsRaw.trim().split(/\s+/) : undefined
    let env: Record<string, string> | undefined
    try {
      const p = JSON.parse(envRaw)
      if (Object.keys(p).length > 0) env = p
    } catch {
      /* ignore */
    }
    await onSave({
      ...(name ? { name } : {}),
      type,
      ...(type === 'stdio'
        ? { command: command.trim(), ...(args ? { args } : {}), ...(env ? { env } : {}) }
        : { url: url.trim() }),
    })
  }

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '7px 10px',
    fontSize: '13px',
    background: 'var(--bg-1)',
    border: '1px solid var(--border-strong)',
    borderRadius: 'var(--r-2)',
    color: 'var(--ink-0)',
    boxSizing: 'border-box',
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isNew ? 'New MCP server' : `Edit ${initial.name}`}
      data-testid="mcp-edit-modal"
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
          width: 'min(92vw, 820px)',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: 'var(--sh-2)',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 18px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>
            {isNew ? 'New MCP server' : `Edit: ${initial.name}`}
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

        {/* Body */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 300px',
            flex: 1,
            overflow: 'hidden',
            minHeight: 0,
          }}
        >
          {/* Form */}
          <div
            style={{
              padding: '16px 18px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            {/* T59-7: JSON validation banner */}
            {jsonError && (
              <div
                data-testid="json-validation-error"
                style={{
                  padding: '8px 10px',
                  background: 'var(--err-soft)',
                  border: '1px solid var(--err)',
                  borderRadius: 'var(--r-2)',
                  fontSize: '12px',
                  color: 'var(--err)',
                }}
              >
                ⚠ JSON invalid: {jsonError}
              </div>
            )}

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

            {/* Name */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label
                htmlFor="mcp-name"
                style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
              >
                Name
              </label>
              <input
                id="mcp-name"
                data-testid="mcp-name-input"
                type="text"
                value={name}
                onChange={(e) => isNew && setName(e.target.value)}
                readOnly={!isNew}
                placeholder="my-server"
                style={{
                  ...inputStyle,
                  fontFamily: 'var(--font-mono)',
                  opacity: !isNew ? 0.7 : 1,
                  cursor: !isNew ? 'not-allowed' : 'text',
                }}
              />
              {!isNew && (
                <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
                  Name is the settings.json key (read-only)
                </span>
              )}
            </div>

            {/* Type toggle */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}>
                Type
              </label>
              <div
                data-testid="type-toggle"
                role="group"
                aria-label="Server type"
                style={{
                  display: 'flex',
                  gap: '2px',
                  background: 'var(--bg-1)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 'var(--r-2)',
                  padding: '2px',
                }}
              >
                {(['stdio', 'http', 'sse'] as McpServerType[]).map((t) => (
                  <button
                    key={t}
                    data-testid={`type-${t}`}
                    aria-pressed={type === t}
                    onClick={() => setType(t)}
                    style={{
                      flex: 1,
                      padding: '5px 0',
                      fontSize: '12px',
                      fontFamily: 'var(--font-mono)',
                      background: type === t ? 'var(--accent)' : 'transparent',
                      color: type === t ? '#1a0d07' : 'var(--ink-2)',
                      border: 'none',
                      borderRadius: 'var(--r-1)',
                      cursor: 'pointer',
                      fontWeight: type === t ? 600 : 400,
                      transition: 'background 120ms',
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* T61E-4: SSE deprecation warning */}
            {type === 'sse' && (
              <div
                data-testid="mcp-sse-warning"
                style={{
                  padding: '8px 10px',
                  background: 'var(--warn-soft)',
                  border: '1px solid #4a3a1f',
                  borderRadius: 'var(--r-2)',
                  fontSize: '12px',
                  color: 'var(--warn)',
                }}
              >
                ⚠ SSE transport is deprecated. Use HTTP instead.
              </div>
            )}

            {/* stdio fields */}
            {type === 'stdio' && (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label
                    htmlFor="mcp-command"
                    style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
                  >
                    Command <span style={{ color: 'var(--err)' }}>*</span>
                  </label>
                  <input
                    id="mcp-command"
                    data-testid="mcp-command-input"
                    type="text"
                    value={command}
                    onChange={(e) => {
                      setCommand(e.target.value)
                      setCmdError(null)
                    }}
                    placeholder="uvx, npx, node, python3…"
                    style={{
                      ...inputStyle,
                      fontFamily: 'var(--font-mono)',
                      border: `1px solid ${cmdError ? 'var(--err)' : 'var(--border-strong)'}`,
                    }}
                  />
                  {cmdError && (
                    <span style={{ fontSize: '11px', color: 'var(--err)' }}>{cmdError}</span>
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label
                    htmlFor="mcp-args"
                    style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
                  >
                    Args{' '}
                    <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>
                      (space-separated)
                    </span>
                  </label>
                  <input
                    id="mcp-args"
                    data-testid="mcp-args-input"
                    type="text"
                    value={argsRaw}
                    onChange={(e) => setArgsRaw(e.target.value)}
                    placeholder="mcp-server-time --tz UTC"
                    style={{ ...inputStyle, fontFamily: 'var(--font-mono)' }}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label
                    htmlFor="mcp-env"
                    style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
                  >
                    Env{' '}
                    <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(JSON object)</span>
                  </label>
                  <textarea
                    id="mcp-env"
                    data-testid="mcp-env-input"
                    value={envRaw}
                    onChange={(e) => setEnvRaw(e.target.value)}
                    rows={3}
                    style={{
                      ...inputStyle,
                      fontFamily: 'var(--font-mono)',
                      fontSize: '12px',
                      resize: 'vertical',
                      border: `1px solid ${jsonError ? 'var(--err)' : 'var(--border-strong)'}`,
                    }}
                    placeholder='{"API_KEY":"secret"}'
                  />
                </div>
              </>
            )}

            {/* http / sse field */}
            {(type === 'http' || type === 'sse') && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label
                  htmlFor="mcp-url"
                  style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
                >
                  URL <span style={{ color: 'var(--err)' }}>*</span>
                </label>
                <input
                  id="mcp-url"
                  data-testid="mcp-url-input"
                  type="url"
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value)
                    setUrlError(null)
                  }}
                  placeholder="https://api.example.com/mcp"
                  style={{
                    ...inputStyle,
                    fontFamily: 'var(--font-mono)',
                    border: `1px solid ${urlError ? 'var(--err)' : 'var(--border-strong)'}`,
                  }}
                />
                {urlError && (
                  <span style={{ fontSize: '11px', color: 'var(--err)' }}>{urlError}</span>
                )}
              </div>
            )}

            {/* T61E-7: Bearer token helper — HTTP/SSE only */}
            {(type === 'http' || type === 'sse') && (
              <div
                data-testid="mcp-bearer-helper"
                style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}
              >
                {!showBearerInput ? (
                  <button
                    data-testid="mcp-bearer-toggle"
                    onClick={() => setShowBearerInput(true)}
                    style={{
                      alignSelf: 'flex-start',
                      padding: '4px 10px',
                      fontSize: '11.5px',
                      background: 'transparent',
                      color: 'var(--accent)',
                      border: '1px solid var(--accent-line)',
                      borderRadius: 'var(--r-2)',
                      cursor: 'pointer',
                    }}
                  >
                    🔑 Add Bearer token
                  </button>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <input
                        data-testid="mcp-bearer-input"
                        type="password"
                        value={bearerToken}
                        onChange={(e) => setBearerToken(e.target.value)}
                        placeholder="Enter bearer token…"
                        style={{
                          flex: 1,
                          padding: '6px 8px',
                          fontSize: '12px',
                          fontFamily: 'var(--font-mono)',
                          background: 'var(--bg-1)',
                          border: '1px solid var(--border-strong)',
                          borderRadius: 'var(--r-2)',
                          color: 'var(--ink-0)',
                          boxSizing: 'border-box',
                        }}
                      />
                      <button
                        data-testid="mcp-bearer-add"
                        onClick={() => {
                          if (!bearerToken.trim()) return
                          // Parse current env JSON and add Authorization header
                          // For HTTP transport, we add to the URL auth concept
                          // Since this modal manages env for stdio, for HTTP we show a hint
                          try {
                            const parsed = JSON.parse(envRaw) as Record<string, string>
                            parsed['AUTHORIZATION'] = `Bearer ${bearerToken.trim()}`
                            setEnvRaw(JSON.stringify(parsed, null, 2))
                          } catch {
                            setEnvRaw(
                              JSON.stringify(
                                { AUTHORIZATION: `Bearer ${bearerToken.trim()}` },
                                null,
                                2,
                              ),
                            )
                          }
                          setBearerToken('')
                          setShowBearerInput(false)
                        }}
                        style={{
                          padding: '6px 12px',
                          fontSize: '11.5px',
                          background: 'var(--accent)',
                          color: '#1a0d07',
                          border: '1px solid var(--accent-deep)',
                          borderRadius: 'var(--r-2)',
                          cursor: 'pointer',
                          fontWeight: 600,
                        }}
                      >
                        Add
                      </button>
                      <button
                        onClick={() => {
                          setShowBearerInput(false)
                          setBearerToken('')
                        }}
                        style={{
                          padding: '6px 10px',
                          fontSize: '11.5px',
                          background: 'transparent',
                          color: 'var(--ink-3)',
                          border: '1px solid var(--border)',
                          borderRadius: 'var(--r-2)',
                          cursor: 'pointer',
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                    <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
                      Sets <code>AUTHORIZATION=Bearer &lt;token&gt;</code> in env vars.
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Actions */}
            <div
              style={{
                display: 'flex',
                gap: '8px',
                justifyContent: 'flex-end',
                borderTop: '1px solid var(--border)',
                paddingTop: '12px',
              }}
            >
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
                  cursor: isSaving ? 'not-allowed' : 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                data-testid="mcp-save-btn"
                onClick={() => void handleSave()}
                disabled={isSaveDisabled}
                title={jsonError ?? undefined}
                style={{
                  padding: '6px 18px',
                  fontSize: '12px',
                  background: isSaveDisabled ? 'var(--bg-3)' : 'var(--accent)',
                  color: isSaveDisabled ? 'var(--ink-3)' : '#1a0d07',
                  border: `1px solid ${isSaveDisabled ? 'var(--border)' : 'var(--accent-deep)'}`,
                  borderRadius: 'var(--r-2)',
                  cursor: isSaveDisabled ? 'not-allowed' : 'pointer',
                  fontWeight: 600,
                }}
              >
                {isSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>

          {/* JSON preview */}
          <div
            style={{
              borderLeft: '1px solid var(--border)',
              padding: '12px 14px',
              background: 'var(--bg-1)',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            <div
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--ink-2)',
                textTransform: 'uppercase',
                letterSpacing: '.05em',
              }}
            >
              JSON preview
            </div>
            <div
              style={{
                fontSize: '10.5px',
                color: 'var(--ink-3)',
                fontFamily: 'var(--font-mono)',
                marginBottom: '4px',
              }}
            >
              settings.json → mcpServers → {name || '<name>'}
            </div>
            <pre
              data-testid="json-preview"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '11.5px',
                color: 'var(--ink-1)',
                background: 'var(--bg-0)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--r-2)',
                padding: '10px 12px',
                overflowX: 'auto',
                whiteSpace: 'pre',
                margin: 0,
              }}
            >
              {jsonPreview}
            </pre>
            <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
              Updates live as you type
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
