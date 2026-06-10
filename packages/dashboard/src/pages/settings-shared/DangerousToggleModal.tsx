/**
 * DangerousToggleModal — confirm before applying dangerous toggles (Sprint 12).
 *
 * Pattern (optimistic-UI-with-rollback):
 * 1. User clicks toggle → caller opens this modal
 * 2. User types "I CONFIRM" → confirms → caller commits state + PUT
 * 3. User cancels → caller reverts toggle to prior state, no PUT
 *
 * Used for: skipDangerousModePermissionPrompt, skipAutoPermissionPrompt,
 *           CCM_LOG_FULL_PAYLOADS, disableAllHooks
 */
import { useEffect, useRef, useState } from 'react'
import { useEscapeKey } from '../../hooks/useEscapeKey'

const CONFIRM_KEYWORD = 'I CONFIRM'

export interface DangerousToggleModalProps {
  /** Field label shown in the modal */
  label: string
  /** Environment variable or field key */
  fieldKey: string
  /** Human-readable description of what enabling this does */
  description: string
  /** Whether the toggle is being enabled (true) or disabled (false) */
  enabling: boolean
  /** Called when user confirms — caller should commit state + PUT */
  onConfirm: () => void
  /** Called when user cancels — caller should revert toggle */
  onCancel: () => void
}

export function DangerousToggleModal({
  label,
  fieldKey,
  description,
  enabling,
  onConfirm,
  onCancel,
}: DangerousToggleModalProps) {
  const [typed, setTyped] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const matches = typed === CONFIRM_KEYWORD

  useEscapeKey(onCancel)

  useEffect(() => {
    setTyped('')
    const t = setTimeout(() => inputRef.current?.focus(), 0)
    return () => clearTimeout(t)
  }, [])

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={`Confirm ${label}`}
      data-testid="dangerous-confirm-modal"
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
        if (e.target === e.currentTarget) onCancel()
      }}
    >
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--err)',
          borderRadius: 'var(--r-3)',
          padding: '20px',
          maxWidth: '440px',
          width: '90vw',
          boxShadow: 'var(--sh-2)',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        {/* Header */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <span style={{ fontSize: '16px' }}>⚠</span>
            <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: 'var(--err)' }}>
              {enabling ? 'Enable' : 'Disable'}: {label}
            </h2>
          </div>
          <code
            style={{
              fontSize: '10.5px',
              fontFamily: 'var(--font-mono)',
              color: 'var(--ink-3)',
              display: 'block',
            }}
          >
            {fieldKey}
          </code>
        </div>

        {/* Description */}
        <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--ink-1)', lineHeight: 1.5 }}>
          {description}
        </p>

        {/* Confirmation input */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label
            htmlFor="danger-confirm-input"
            style={{ fontSize: '11.5px', color: 'var(--ink-2)', fontWeight: 500 }}
          >
            Type <strong style={{ fontFamily: 'var(--font-mono)' }}>{CONFIRM_KEYWORD}</strong> to
            continue
          </label>
          <input
            ref={inputRef}
            id="danger-confirm-input"
            data-testid="dangerous-confirm-input"
            type="text"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && matches) onConfirm()
            }}
            placeholder={CONFIRM_KEYWORD}
            autoComplete="off"
            style={{
              padding: '8px 10px',
              fontSize: '13px',
              fontFamily: 'var(--font-mono)',
              background: 'var(--bg-1)',
              border: `1px solid ${matches ? 'var(--err)' : 'var(--border-strong)'}`,
              borderRadius: 'var(--r-2)',
              color: 'var(--ink-0)',
            }}
          />
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button
            onClick={onCancel}
            style={{
              padding: '6px 14px',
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
            data-testid="dangerous-confirm-submit"
            onClick={onConfirm}
            disabled={!matches}
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: matches ? 'var(--err)' : 'var(--bg-3)',
              color: matches ? '#fff' : 'var(--ink-3)',
              border: `1px solid ${matches ? '#7a1a1a' : 'var(--border)'}`,
              borderRadius: 'var(--r-2)',
              cursor: matches ? 'pointer' : 'not-allowed',
              fontWeight: 500,
            }}
          >
            {enabling ? 'Enable' : 'Disable'} anyway
          </button>
        </div>
      </div>
    </div>
  )
}
