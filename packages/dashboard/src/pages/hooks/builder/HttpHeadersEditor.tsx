/**
 * HttpHeadersEditor — Sprint 61A T61A-4/T61A-9.
 * HTTP headers key-value pairs + allowedEnvVars chip multi-input.
 */
import { useState } from 'react'
import type { HookExtraFields } from './buildHookConfig'

export interface HttpHeadersEditorProps {
  extra: HookExtraFields
  onChange: (partial: Partial<HookExtraFields>) => void
}

export function HttpHeadersEditor({ extra, onChange }: HttpHeadersEditorProps) {
  const [newEnvVar, setNewEnvVar] = useState('')

  function addHeader() {
    onChange({ headers: [...extra.headers, { key: '', value: '' }] })
  }

  function removeHeader(idx: number) {
    onChange({ headers: extra.headers.filter((_, i) => i !== idx) })
  }

  function updateHeader(idx: number, field: 'key' | 'value', val: string) {
    const next = extra.headers.map((h, i) => (i === idx ? { ...h, [field]: val } : h))
    onChange({ headers: next })
  }

  function addEnvVar() {
    const v = newEnvVar.trim().toUpperCase()
    if (!v || extra.allowedEnvVars.includes(v)) return
    onChange({ allowedEnvVars: [...extra.allowedEnvVars, v] })
    setNewEnvVar('')
  }

  function removeEnvVar(v: string) {
    onChange({ allowedEnvVars: extra.allowedEnvVars.filter((x) => x !== v) })
  }

  const inputStyle: React.CSSProperties = {
    padding: '6px 8px',
    fontSize: '12px',
    fontFamily: 'var(--font-mono)',
    background: 'var(--bg-1)',
    border: '1px solid var(--border-strong)',
    borderRadius: 'var(--r-2)',
    color: 'var(--ink-0)',
    boxSizing: 'border-box',
  }

  return (
    <div
      data-testid="http-headers-editor"
      style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
    >
      {/* URL input */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <label
          htmlFor="http-url"
          style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
        >
          URL <span style={{ color: 'var(--err)' }}>*</span>
        </label>
        <input
          id="http-url"
          data-testid="http-url-input"
          type="url"
          placeholder="https://hooks.example.com/claude"
          style={{ ...inputStyle, width: '100%' }}
        />
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
          CCM will POST the hook payload as JSON to this URL.
        </span>
      </div>

      {/* Headers */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}>
            Headers
          </span>
          <button
            data-testid="add-header-btn"
            onClick={addHeader}
            style={{
              padding: '3px 8px',
              fontSize: '11px',
              background: 'var(--bg-3)',
              color: 'var(--ink-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
            }}
          >
            + Add header
          </button>
        </div>

        {extra.headers.length === 0 && (
          <div
            data-testid="headers-empty"
            style={{ fontSize: '11px', color: 'var(--ink-3)', fontStyle: 'italic' }}
          >
            No custom headers. Click &ldquo;Add header&rdquo; to add one.
          </div>
        )}

        {extra.headers.map((h, idx) => (
          <div
            key={idx}
            data-testid={`header-row-${idx}`}
            style={{ display: 'flex', gap: '6px', alignItems: 'center' }}
          >
            <input
              aria-label={`Header ${idx + 1} key`}
              type="text"
              value={h.key}
              onChange={(e) => updateHeader(idx, 'key', e.target.value)}
              placeholder="X-Header-Name"
              style={{ ...inputStyle, flex: '0 0 38%' }}
            />
            <span style={{ color: 'var(--ink-3)', fontSize: '12px' }}>:</span>
            <input
              aria-label={`Header ${idx + 1} value`}
              type="text"
              value={h.value}
              onChange={(e) => updateHeader(idx, 'value', e.target.value)}
              placeholder="value"
              style={{ ...inputStyle, flex: 1 }}
            />
            <button
              aria-label={`Remove header ${idx + 1}`}
              onClick={() => removeHeader(idx)}
              style={{
                padding: '4px 7px',
                fontSize: '12px',
                background: 'transparent',
                color: 'var(--err)',
                border: 'none',
                cursor: 'pointer',
                borderRadius: 'var(--r-1)',
                flexShrink: 0,
              }}
            >
              ✕
            </button>
          </div>
        ))}
      </div>

      {/* Allowed env vars */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}>
          Allowed env vars{' '}
          <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(forwarded to handler)</span>
        </span>

        {extra.allowedEnvVars.length > 0 && (
          <div
            data-testid="env-var-chips"
            style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}
          >
            {extra.allowedEnvVars.map((v) => (
              <span
                key={v}
                data-testid={`env-chip-${v}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '2px 7px 2px 8px',
                  fontSize: '11px',
                  fontFamily: 'var(--font-mono)',
                  background: 'var(--bg-3)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: '999px',
                  color: 'var(--ink-1)',
                }}
              >
                {v}
                <button
                  aria-label={`Remove env var ${v}`}
                  onClick={() => removeEnvVar(v)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: '0 1px',
                    fontSize: '10px',
                    color: 'var(--ink-3)',
                    lineHeight: 1,
                  }}
                >
                  ✕
                </button>
              </span>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', gap: '6px' }}>
          <input
            data-testid="env-var-input"
            type="text"
            value={newEnvVar}
            onChange={(e) => setNewEnvVar(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addEnvVar()
              }
            }}
            placeholder="MY_ENV_VAR"
            style={{ ...inputStyle, flex: 1 }}
          />
          <button
            data-testid="add-env-var-btn"
            onClick={addEnvVar}
            style={{
              padding: '6px 10px',
              fontSize: '11.5px',
              background: 'var(--bg-3)',
              color: 'var(--ink-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            Add
          </button>
        </div>
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
          Press Enter or &ldquo;Add&rdquo; to add. Names are uppercased automatically.
        </span>
      </div>
    </div>
  )
}
