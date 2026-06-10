/**
 * UnknownFieldsEditor — collapsible editor for unknown settings.json keys (ADR-007).
 *
 * Shows keys not in the known settings schema as editable raw JSON.
 * Preserves unknown keys through the Sprint 3 settings writer.
 *
 * __proto__ protection (4 layers per Sprint 4 bug class):
 *   1. Client display: __proto__ keys are not rendered as editable
 *   2. Client parse: if user types __proto__, shows inline error "reserved key (security)"
 *   3. Client submit: blocks save if __proto__ found in parsed JSON
 *   4. Server 422 unsafe_key: surfaces as friendly "this key is reserved (security)"
 *
 * SSE: listens for settings.changed events → shows "external edit" banner.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { SettingsScope } from '../api/client'
import { useSettingsChanged } from '../hooks/useSettingsChanged'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface UnknownFieldsEditorProps {
  /** The unknown fields from the settings payload (already filtered from known keys) */
  settings: Record<string, unknown>
  /** Called with updated unknown fields on save */
  onChange: (fields: Record<string, unknown>) => Promise<void>
  /** Current scope — passed to useSettingsChanged for SSE subscription */
  scope: SettingsScope
  /** Base URL for SSE connection. Defaults to localhost:3456 */
  baseUrl?: string
  'data-testid'?: string
}

// ─── Security helpers ─────────────────────────────────────────────────────────

const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function detectReservedKey(obj: unknown, depth = 0): string | null {
  if (depth > 10) return null // prevent infinite recursion
  if (obj === null || typeof obj !== 'object') return null

  for (const key of Object.keys(obj)) {
    if (RESERVED_KEYS.has(key)) return key
    const nested = detectReservedKey((obj as Record<string, unknown>)[key], depth + 1)
    if (nested != null) return nested
  }
  return null
}

function filterReservedKeys(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(obj)) {
    if (!RESERVED_KEYS.has(key)) {
      result[key] = value
    }
  }
  return result
}

// ─── Component ────────────────────────────────────────────────────────────────

export function UnknownFieldsEditor({
  settings,
  onChange,
  scope,
  baseUrl,
  'data-testid': testId,
}: UnknownFieldsEditorProps) {
  // Filter reserved keys before display (layer 1)
  const safeSettings = filterReservedKeys(settings)
  const isEmpty = Object.keys(safeSettings).length === 0

  const [isCollapsed, setIsCollapsed] = useState(isEmpty)
  const [editJson, setEditJson] = useState(() => JSON.stringify(safeSettings, null, 2))
  const [parseError, setParseError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [isDirty, setIsDirty] = useState(false)
  const [showExternalEdit, setShowExternalEdit] = useState(false)

  const originalRef = useRef(JSON.stringify(safeSettings))

  // Sync settings prop changes (e.g. after external SSE refresh)
  useEffect(() => {
    const newJson = JSON.stringify(filterReservedKeys(settings), null, 2)
    if (newJson !== originalRef.current) {
      originalRef.current = newJson
      if (!isDirty) {
        setEditJson(newJson)
      }
    }
  }, [settings, isDirty])

  // SSE: listen for settings.changed events on this scope
  const { changeCount } = useSettingsChanged(baseUrl)
  const prevChangeCount = useRef(changeCount)
  useEffect(() => {
    if (changeCount > prevChangeCount.current) {
      prevChangeCount.current = changeCount
      setShowExternalEdit(true)
    }
  }, [changeCount])

  // Handle JSON edit
  const handleEdit = useCallback((raw: string) => {
    setEditJson(raw)
    setIsDirty(raw !== originalRef.current)
    setSaveError(null)

    // Validate JSON (layer 2: parse error)
    if (raw.trim() === '') {
      setParseError(null)
      return
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch (err) {
      setParseError(`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`)
      return
    }

    // Layer 2: client-side __proto__ detection
    if (typeof parsed === 'object' && parsed !== null) {
      const reservedKey = detectReservedKey(parsed)
      if (reservedKey != null) {
        setParseError(`"${reservedKey}" is a reserved key (security) — remove it to continue`)
        return
      }
    }

    setParseError(null)
  }, [])

  // Handle save
  const handleSave = useCallback(async () => {
    setParseError(null)
    setSaveError(null)

    let parsed: Record<string, unknown>
    try {
      const raw = JSON.parse(editJson.trim() || '{}') as unknown
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        setParseError('Unknown fields must be a JSON object (not array or primitive)')
        return
      }
      parsed = raw as Record<string, unknown>
    } catch (err) {
      setParseError(`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`)
      return
    }

    // Layer 3: client block before submit
    const reservedKey = detectReservedKey(parsed)
    if (reservedKey != null) {
      setParseError(`"${reservedKey}" is a reserved key (security) — cannot save`)
      return
    }

    setIsSaving(true)
    try {
      await onChange(parsed)
      originalRef.current = JSON.stringify(parsed, null, 2)
      setIsDirty(false)
      setShowExternalEdit(false)
    } catch (err) {
      // Layer 4: server 422 unsafe_key → friendly message
      if (
        err != null &&
        typeof err === 'object' &&
        'code' in err &&
        (err as { code: string }).code === 'unsafe_key'
      ) {
        setSaveError(
          'A reserved key was rejected by the server (security). Remove "__proto__", "constructor", or "prototype" keys.',
        )
      } else {
        setSaveError(err instanceof Error ? err.message : 'Save failed — retry')
      }
    } finally {
      setIsSaving(false)
    }
  }, [editJson, onChange])

  const handleCancel = useCallback(() => {
    setEditJson(originalRef.current)
    setIsDirty(false)
    setParseError(null)
    setSaveError(null)
  }, [])

  const handleDismissExternalEdit = useCallback(() => setShowExternalEdit(false), [])

  const displayError = parseError ?? saveError

  return (
    <div data-testid={testId} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      {/* Header / toggle */}
      <button
        data-testid={testId != null ? `${testId}-toggle` : 'unknown-fields-toggle'}
        onClick={() => setIsCollapsed((c) => !c)}
        aria-expanded={!isCollapsed}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          background: 'none',
          border: 'none',
          padding: 0,
          cursor: 'pointer',
          color: 'var(--ink-2)',
          fontSize: '11px',
          fontWeight: 500,
          textAlign: 'left',
        }}
      >
        <span aria-hidden="true" style={{ fontSize: '10px' }}>
          {isCollapsed ? '▶' : '▼'}
        </span>
        Unknown fields
        {!isEmpty && (
          <span
            style={{
              fontSize: '10px',
              padding: '1px 5px',
              background: 'var(--bg-4)',
              borderRadius: '999px',
              color: 'var(--ink-2)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {Object.keys(safeSettings).length}
          </span>
        )}
        {isDirty && (
          <span
            data-testid={testId != null ? `${testId}-unsaved` : 'unknown-fields-unsaved'}
            style={{
              fontSize: '10px',
              padding: '1px 5px',
              background: 'var(--warn-soft)',
              border: '1px solid var(--warn)',
              borderRadius: '999px',
              color: 'var(--warn)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            unsaved
          </span>
        )}
      </button>

      {!isCollapsed && (
        <div
          data-testid={testId != null ? `${testId}-body` : 'unknown-fields-body'}
          style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}
        >
          {/* External edit banner */}
          {showExternalEdit && (
            <div
              data-testid={
                testId != null ? `${testId}-external-edit` : 'unknown-fields-external-edit'
              }
              role="status"
              aria-live="polite"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 10px',
                background: 'var(--info-soft)',
                border: '1px solid var(--info)',
                borderRadius: 'var(--r-2)',
                fontSize: '11px',
                color: 'var(--info)',
              }}
            >
              <span style={{ flex: 1 }}>
                Settings were changed externally. Reload to see latest values.
              </span>
              <button
                onClick={handleDismissExternalEdit}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--info)',
                  cursor: 'pointer',
                  fontSize: '11px',
                }}
              >
                Dismiss
              </button>
            </div>
          )}

          {isEmpty ? (
            <p
              data-testid={testId != null ? `${testId}-empty` : 'unknown-fields-empty'}
              style={{ margin: 0, fontSize: '11px', color: 'var(--ink-3)', fontStyle: 'italic' }}
            >
              No unknown fields — all keys are recognized.
            </p>
          ) : (
            <>
              <textarea
                data-testid={testId != null ? `${testId}-textarea` : 'unknown-fields-textarea'}
                value={editJson}
                onChange={(e) => handleEdit(e.target.value)}
                aria-label="Unknown settings fields (JSON)"
                aria-describedby={
                  displayError != null ? `${testId ?? 'unknown-fields'}-error` : undefined
                }
                aria-invalid={displayError != null || undefined}
                spellCheck={false}
                style={{
                  background: 'var(--bg-0)',
                  border: `1px solid ${displayError != null ? 'var(--err)' : 'var(--border-strong)'}`,
                  borderRadius: 'var(--r-2)',
                  padding: '8px 10px',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '11.5px',
                  color: 'var(--ink-0)',
                  lineHeight: '1.55',
                  minHeight: '120px',
                  resize: 'vertical',
                  outline: 'none',
                  width: '100%',
                  boxSizing: 'border-box',
                }}
              />

              {/* Error display */}
              {displayError != null && (
                <span
                  id={`${testId ?? 'unknown-fields'}-error`}
                  data-testid={testId != null ? `${testId}-error` : 'unknown-fields-error'}
                  role="alert"
                  aria-live="polite"
                  style={{ fontSize: '11px', color: 'var(--err)' }}
                >
                  {displayError}
                </span>
              )}

              {/* Save / Cancel */}
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  data-testid={testId != null ? `${testId}-save` : 'unknown-fields-save'}
                  onClick={handleSave}
                  disabled={isSaving || parseError != null || !isDirty}
                  style={{
                    padding: '4px 10px',
                    fontSize: '11px',
                    background: isDirty && parseError == null ? 'var(--accent)' : 'var(--bg-3)',
                    color: isDirty && parseError == null ? '#1a0d07' : 'var(--ink-3)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 'var(--r-2)',
                    cursor: isSaving || parseError != null || !isDirty ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isSaving ? 'Saving…' : 'Save'}
                </button>
                <button
                  data-testid={testId != null ? `${testId}-cancel` : 'unknown-fields-cancel'}
                  onClick={handleCancel}
                  disabled={!isDirty}
                  style={{
                    padding: '4px 10px',
                    fontSize: '11px',
                    background: 'transparent',
                    color: 'var(--ink-2)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 'var(--r-2)',
                    cursor: !isDirty ? 'not-allowed' : 'pointer',
                  }}
                >
                  Cancel
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
