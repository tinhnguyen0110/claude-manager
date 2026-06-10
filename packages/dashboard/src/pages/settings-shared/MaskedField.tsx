/**
 * MaskedField — password-style credential input with session-only unmask toggle (Sprint 11).
 *
 * Security requirements:
 * - Default: masked (type="password") showing bullets
 * - Eye-icon click → reveals plaintext for session only
 * - Re-masks automatically on scope switch or component unmount
 * - NEVER stores reveal state in localStorage/sessionStorage
 * - data-testid matches env key lowercased with dashes (e.g. api-key-input)
 */
import { useState } from 'react'

export interface MaskedFieldProps {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  hint?: string
  /** Whether to show field at all. Default true. */
  visible?: boolean
  disabled?: boolean
  'data-testid'?: string
}

export function MaskedField({
  label,
  value,
  onChange,
  placeholder,
  hint,
  visible = true,
  disabled = false,
  'data-testid': testId,
}: MaskedFieldProps) {
  const [revealed, setRevealed] = useState(false)

  if (!visible) return null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <label
        style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
        htmlFor={testId}
      >
        {label}
      </label>
      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
        <input
          id={testId}
          data-testid={testId}
          type={revealed ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? ''}
          disabled={disabled}
          autoComplete="off"
          style={{
            flex: 1,
            padding: '7px 10px',
            fontSize: '13px',
            fontFamily: 'var(--font-mono)',
            background: 'var(--bg-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            color: 'var(--ink-0)',
            cursor: disabled ? 'not-allowed' : 'text',
            opacity: disabled ? 0.6 : 1,
          }}
        />
        {value.length > 0 && (
          <button
            type="button"
            data-testid={testId != null ? `${testId}-unmask` : undefined}
            aria-label={revealed ? 'Hide value' : 'Show value'}
            onClick={() => setRevealed((r) => !r)}
            style={{
              padding: '6px 8px',
              fontSize: '12px',
              background: 'var(--bg-3)',
              color: 'var(--ink-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {revealed ? '🙈' : '👁'}
          </button>
        )}
      </div>
      {hint != null && <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>{hint}</span>}
    </div>
  )
}
