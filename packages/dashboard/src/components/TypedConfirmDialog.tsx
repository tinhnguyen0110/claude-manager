/**
 * TypedConfirmDialog — danger-zone confirmation requiring an exact typed keyword.
 *
 * Sprint 8 / T_41. Used by Settings (S13) for the three destructive actions:
 *   - RESET    → reset server config to defaults
 *   - WIPE     → clear all session/event/task data
 *   - UNINSTALL → uninstall ccm hooks from Claude Code settings.json
 *
 * a11y:
 *   - role="dialog" with aria-modal="true" + aria-labelledby/describedby
 *   - traps focus on the input on open
 *   - Escape closes (cancel)
 *   - Enter submits when keyword matches; ignored otherwise
 */
import { useEffect, useId, useRef, useState } from 'react'

export interface TypedConfirmDialogProps {
  /** Whether the dialog is visible. */
  open: boolean
  /** Title shown at the top of the dialog. */
  title: string
  /** Body text — describe the consequences. */
  description: string
  /** Exact keyword the user must type (case-sensitive). */
  keyword: string
  /** Label for the Confirm button. */
  confirmLabel?: string
  /** Called when user types the keyword and clicks Confirm. */
  onConfirm: () => void
  /** Called on Escape, Cancel button, or backdrop click. */
  onCancel: () => void
  'data-testid'?: string
}

export function TypedConfirmDialog({
  open,
  title,
  description,
  keyword,
  confirmLabel = 'Confirm',
  onConfirm,
  onCancel,
  'data-testid': testId,
}: TypedConfirmDialogProps) {
  const [typed, setTyped] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const titleId = useId()
  const descId = useId()
  const matches = typed === keyword

  // Reset typed state every time the dialog opens
  useEffect(() => {
    if (open) {
      setTyped('')
      // Defer focus to next tick so the input is mounted
      const t = setTimeout(() => inputRef.current?.focus(), 0)
      return () => clearTimeout(t)
    }
    return undefined
  }, [open])

  // Escape key cancels
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCancel()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  if (!open) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (matches) onConfirm()
  }

  return (
    <div
      data-testid={testId ?? 'typed-confirm-backdrop'}
      onClick={onCancel}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.55)',
        display: 'grid',
        placeItems: 'center',
        zIndex: 1000,
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        data-testid={testId != null ? `${testId}-dialog` : 'typed-confirm-dialog'}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--err)',
          borderRadius: 'var(--r-3)',
          padding: '20px 22px',
          minWidth: 380,
          maxWidth: 480,
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          color: 'var(--ink-1)',
        }}
      >
        <h3
          id={titleId}
          style={{
            margin: 0,
            fontSize: '14px',
            fontWeight: 600,
            color: 'var(--err)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          ⚠ {title}
        </h3>

        <p id={descId} style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.5 }}>
          {description}
        </p>

        <label
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '5px',
            fontSize: '11.5px',
            color: 'var(--ink-2)',
          }}
        >
          <span>
            Type{' '}
            <code style={{ color: 'var(--err)', fontFamily: 'var(--font-mono)' }}>{keyword}</code>{' '}
            to confirm:
          </span>
          <input
            ref={inputRef}
            type="text"
            value={typed}
            autoComplete="off"
            spellCheck={false}
            data-testid={testId != null ? `${testId}-input` : 'typed-confirm-input'}
            onChange={(e) => setTyped(e.target.value)}
            style={{
              padding: '6px 10px',
              fontSize: '13px',
              fontFamily: 'var(--font-mono)',
              background: 'var(--bg-3)',
              color: 'var(--ink-0)',
              border: `1px solid ${matches ? 'var(--ok)' : 'var(--border-strong)'}`,
              borderRadius: 'var(--r-2)',
              outline: 'none',
            }}
          />
        </label>

        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={onCancel}
            data-testid={testId != null ? `${testId}-cancel` : 'typed-confirm-cancel'}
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
            type="submit"
            disabled={!matches}
            data-testid={testId != null ? `${testId}-confirm` : 'typed-confirm-confirm'}
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: matches ? 'var(--err)' : 'var(--bg-4)',
              color: matches ? '#fff' : 'var(--ink-3)',
              border: 'none',
              borderRadius: 'var(--r-2)',
              cursor: matches ? 'pointer' : 'not-allowed',
              fontWeight: 500,
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  )
}
