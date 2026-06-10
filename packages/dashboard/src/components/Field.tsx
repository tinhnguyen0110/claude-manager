/**
 * Field<T> — form input primitive for CCM settings screens.
 *
 * Two modes:
 * - 'debounced' (default): fires onChange after 350ms, no save button
 * - 'save-button': explicit Save/Cancel; shows "unsaved" dirty pill
 *
 * Security invariants (cannot be overridden):
 * - `secret=true` → forces save-button mode + masks input (prevents partial-secret leaks)
 * - `dangerous=true` → forces save-button + requires inline confirm before calling onChange
 *
 * a11y: label is always associated, errors are aria-live="polite",
 * required fields have aria-required, Enter in save-button mode is blocked.
 */

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react'
import { useDebounced } from '../hooks/useDebounced'

// ─── Types ────────────────────────────────────────────────────────────────────

export type FieldMode = 'debounced' | 'save-button'
export type FieldType = 'text' | 'number' | 'textarea' | 'toggle'

export interface FieldProps<T extends string | number | boolean> {
  label: string
  value: T
  onChange: (val: T) => void

  /** Input variant. Default: 'text'. */
  type?: FieldType
  /** Controls auto-save vs explicit save. Default: 'debounced'.
   *  Forced to 'save-button' when secret or dangerous. */
  mode?: FieldMode
  /** Debounce delay in ms. Only used in 'debounced' mode. Default: 350. */
  debounceMs?: number

  // Presentation
  hint?: string
  placeholder?: string
  /** Client-side validation error (displayed below field). */
  error?: string
  /** Server-returned error (422 / 5xx). Displayed inline, never auto-cleared. */
  serverError?: string

  // Constraints
  disabled?: boolean
  required?: boolean
  maxLength?: number
  min?: number
  max?: number

  // Behavioral modifiers
  /** Masks input + forces save-button (cannot be overridden). */
  secret?: boolean
  /** Adds confirm step before saving + forces save-button. */
  dangerous?: boolean

  // Test hooks
  'data-testid'?: string
}

// ─── Component ────────────────────────────────────────────────────────────────

export function Field<T extends string | number | boolean>({
  label,
  value,
  onChange,
  type = 'text',
  mode: modeProp = 'debounced',
  debounceMs = 350,
  hint,
  placeholder,
  error,
  serverError,
  disabled = false,
  required = false,
  maxLength,
  min,
  max,
  secret = false,
  dangerous = false,
  'data-testid': testId,
}: FieldProps<T>) {
  // Security invariant: secret or dangerous always forces save-button
  const effectiveMode: FieldMode = secret === true || dangerous === true ? 'save-button' : modeProp

  const inputId = useId()
  const errorId = useId()
  const hintId = useId()

  // ── Local input state ────────────────────────────────────────────────────
  // Both modes maintain a local copy — debounced mode syncs it outward automatically,
  // save-button mode only pushes on explicit Save.
  const [localValue, setLocalValue] = useState<T>(value)
  const isDirty = !Object.is(localValue, value)

  // Sync external changes into local state only when not dirty (avoids overwriting edits)
  useEffect(() => {
    if (!isDirty) {
      setLocalValue(value)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  // ── Debounced mode: auto-fire onChange ───────────────────────────────────
  const debouncedLocal = useDebounced<T>(localValue, debounceMs)
  const isFirstRender = useRef(true)

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    if (effectiveMode === 'debounced') {
      onChange(debouncedLocal)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedLocal, effectiveMode])

  // ── Dangerous mode: inline confirm state ────────────────────────────────
  const [confirmPending, setConfirmPending] = useState(false)

  // ── Handlers ─────────────────────────────────────────────────────────────

  const handleChange = useCallback(
    (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (type === 'number') {
        const num = e.target.value === '' ? NaN : Number(e.target.value)
        setLocalValue(num as T)
      } else {
        setLocalValue(e.target.value as T)
      }
    },
    [type],
  )

  const handleToggle = useCallback(() => {
    const next = !localValue as T
    setLocalValue(next)
    if (effectiveMode === 'debounced') {
      onChange(next)
    }
  }, [localValue, effectiveMode, onChange])

  // Anti-fat-finger: block Enter from submitting in save-button mode
  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (effectiveMode === 'save-button' && e.key === 'Enter') {
        e.preventDefault()
      }
    },
    [effectiveMode],
  )

  const handleSave = useCallback(() => {
    if (dangerous === true) {
      setConfirmPending(true)
      return
    }
    onChange(localValue)
  }, [dangerous, localValue, onChange])

  const handleConfirmSave = useCallback(() => {
    setConfirmPending(false)
    onChange(localValue)
  }, [localValue, onChange])

  const handleCancelConfirm = useCallback(() => {
    setConfirmPending(false)
  }, [])

  const handleCancel = useCallback(() => {
    setLocalValue(value)
  }, [value])

  // ── Derived ──────────────────────────────────────────────────────────────

  const displayError = error ?? serverError
  const ariaDescribedBy =
    [displayError != null ? errorId : null, hint != null ? hintId : null]
      .filter(Boolean)
      .join(' ') || undefined

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <div data-testid={testId} style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
      {/* Label row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <label
          htmlFor={type === 'toggle' ? undefined : inputId}
          style={{
            fontSize: '11px',
            color: 'var(--ink-2)',
            fontWeight: 500,
            letterSpacing: '.01em',
            cursor: type === 'toggle' ? 'pointer' : undefined,
          }}
          onClick={type === 'toggle' ? handleToggle : undefined}
        >
          {label}
          {required && (
            <span aria-hidden="true" style={{ color: 'var(--err)', marginLeft: '3px' }}>
              *
            </span>
          )}
        </label>

        {/* Unsaved pill — only in save-button mode */}
        {effectiveMode === 'save-button' && isDirty && (
          <span
            data-testid={testId != null ? `${testId}-unsaved-pill` : 'unsaved-pill'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '1px 6px',
              background: 'var(--warn-soft)',
              border: '1px solid var(--warn)',
              borderRadius: '999px',
              fontSize: '10px',
              color: 'var(--warn)',
              fontFamily: 'var(--font-mono)',
              letterSpacing: '.01em',
            }}
          >
            unsaved
          </span>
        )}

        {/* Dangerous badge */}
        {dangerous === true && (
          <span
            style={{
              fontSize: '10px',
              color: 'var(--err)',
              fontFamily: 'var(--font-mono)',
              padding: '1px 5px',
              border: '1px solid var(--err)',
              borderRadius: 'var(--r-1)',
            }}
          >
            ⚠ dangerous
          </span>
        )}
      </div>

      {/* Input */}
      {type === 'toggle' ? (
        <button
          id={inputId}
          role="switch"
          aria-checked={localValue as boolean}
          aria-label={label}
          aria-required={required || undefined}
          aria-describedby={ariaDescribedBy}
          disabled={disabled}
          onClick={handleToggle}
          data-testid={testId != null ? `${testId}-toggle` : 'field-toggle'}
          style={{
            width: '30px',
            height: '16px',
            borderRadius: '999px',
            background: (localValue as boolean) ? 'var(--accent)' : 'var(--bg-4)',
            border: `1px solid ${(localValue as boolean) ? 'var(--accent-deep)' : 'var(--border-strong)'}`,
            position: 'relative',
            cursor: disabled ? 'not-allowed' : 'pointer',
            padding: 0,
            flexShrink: 0,
            alignSelf: 'flex-start',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: '1px',
              left: (localValue as boolean) ? '15px' : '1px',
              width: '12px',
              height: '12px',
              borderRadius: '50%',
              background: (localValue as boolean) ? '#fff' : 'var(--ink-2)',
              transition: 'left .15s',
            }}
          />
        </button>
      ) : type === 'textarea' ? (
        <textarea
          id={inputId}
          value={String(localValue)}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          required={required}
          aria-required={required || undefined}
          aria-describedby={ariaDescribedBy}
          aria-invalid={displayError != null || undefined}
          maxLength={maxLength}
          placeholder={placeholder}
          data-testid={testId != null ? `${testId}-textarea` : 'field-textarea'}
          style={{
            background: 'var(--bg-1)',
            border: `1px solid ${displayError != null ? 'var(--err)' : 'var(--border-strong)'}`,
            borderRadius: 'var(--r-2)',
            padding: '6px 9px',
            color: 'var(--ink-0)',
            fontSize: '12px',
            fontFamily: 'var(--font-sans)',
            resize: 'vertical',
            minHeight: '72px',
            outline: 'none',
            width: '100%',
          }}
        />
      ) : (
        <input
          id={inputId}
          type={secret === true ? 'password' : type}
          value={
            type === 'number'
              ? Number.isNaN(localValue)
                ? ''
                : String(localValue)
              : String(localValue)
          }
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          required={required}
          aria-required={required || undefined}
          aria-describedby={ariaDescribedBy}
          aria-invalid={displayError != null || undefined}
          maxLength={maxLength}
          min={min}
          max={max}
          placeholder={placeholder}
          data-testid={testId != null ? `${testId}-input` : 'field-input'}
          style={{
            background: 'var(--bg-1)',
            border: `1px solid ${displayError != null ? 'var(--err)' : 'var(--border-strong)'}`,
            borderRadius: 'var(--r-2)',
            padding: '5px 9px',
            color: 'var(--ink-0)',
            fontSize: '12px',
            fontFamily: 'var(--font-sans)',
            outline: 'none',
            width: '100%',
          }}
        />
      )}

      {/* Save-button mode: action row */}
      {effectiveMode === 'save-button' && (
        <div style={{ display: 'flex', gap: '6px', marginTop: '2px' }}>
          <button
            onClick={handleSave}
            disabled={disabled || !isDirty}
            data-testid={testId != null ? `${testId}-save` : 'field-save'}
            style={{
              padding: '4px 10px',
              fontSize: '11px',
              background: isDirty ? 'var(--accent)' : 'var(--bg-3)',
              color: isDirty ? '#1a0d07' : 'var(--ink-3)',
              border: `1px solid ${isDirty ? 'var(--accent-deep)' : 'var(--border-strong)'}`,
              borderRadius: 'var(--r-2)',
              cursor: disabled || !isDirty ? 'not-allowed' : 'pointer',
              fontFamily: 'var(--font-sans)',
              fontWeight: 500,
            }}
          >
            Save
          </button>
          <button
            onClick={handleCancel}
            disabled={disabled || !isDirty}
            data-testid={testId != null ? `${testId}-cancel` : 'field-cancel'}
            style={{
              padding: '4px 10px',
              fontSize: '11px',
              background: 'transparent',
              color: 'var(--ink-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: disabled || !isDirty ? 'not-allowed' : 'pointer',
              fontFamily: 'var(--font-sans)',
            }}
          >
            Cancel
          </button>
        </div>
      )}

      {/* Dangerous: inline confirm prompt */}
      {confirmPending && (
        <div
          data-testid={testId != null ? `${testId}-confirm` : 'field-confirm'}
          role="alertdialog"
          aria-label="Confirm dangerous change"
          style={{
            padding: '8px 10px',
            background: 'var(--err-soft)',
            border: '1px solid var(--err)',
            borderRadius: 'var(--r-2)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '11px',
            color: 'var(--err)',
          }}
        >
          <span style={{ flex: 1 }}>⚠ This is a destructive change. Are you sure?</span>
          <button
            onClick={handleConfirmSave}
            data-testid={testId != null ? `${testId}-confirm-ok` : 'field-confirm-ok'}
            style={{
              padding: '3px 8px',
              fontSize: '11px',
              background: 'var(--err)',
              color: '#fff',
              border: 'none',
              borderRadius: 'var(--r-1)',
              cursor: 'pointer',
            }}
          >
            Confirm
          </button>
          <button
            onClick={handleCancelConfirm}
            data-testid={testId != null ? `${testId}-confirm-cancel` : 'field-confirm-cancel'}
            style={{
              padding: '3px 8px',
              fontSize: '11px',
              background: 'transparent',
              color: 'var(--err)',
              border: '1px solid var(--err)',
              borderRadius: 'var(--r-1)',
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
        </div>
      )}

      {/* Hint */}
      {hint != null && (
        <span id={hintId} style={{ fontSize: '11px', color: 'var(--ink-3)' }}>
          {hint}
        </span>
      )}

      {/* Error (client-side or server) */}
      {displayError != null && (
        <span
          id={errorId}
          role="alert"
          aria-live="polite"
          data-testid={testId != null ? `${testId}-error` : 'field-error'}
          style={{ fontSize: '11px', color: 'var(--err)' }}
        >
          {displayError}
        </span>
      )}
    </div>
  )
}
