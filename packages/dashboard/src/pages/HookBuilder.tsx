/**
 * HookBuilder — Screen 6 part 2 (Sprint 10).
 * Sprint 56B T56B-5: refactored from 1100 LOC to thin orchestrator.
 *
 * Route: /hooks/builder
 * Sub-components: pages/hooks/builder/
 *   HookBuilderForm.tsx, useHookBuilderForm.ts, buildHookConfig.ts,
 *   EventSelector, MatcherInput, ExecutionTypeSelector, ActionTypeSelector,
 *   ScriptEditor, PreviewStep, WizardNavigation, ValidateButton
 */
import { useNavigate, useSearchParams } from 'react-router-dom'
import { JsonPreview } from '../components/JsonPreview'
import { useHookBuilderForm } from './hooks/builder/useHookBuilderForm'
import { HookBuilderForm } from './hooks/builder/HookBuilderForm'

export function HookBuilder() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const editId = searchParams.get('edit')

  const form = useHookBuilderForm(editId)

  return (
    <div data-testid="screen-hook-builder" style={{ padding: '18px 22px 28px' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          paddingBottom: '14px',
          marginBottom: '14px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div>
          <div
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              color: 'var(--ink-3)',
              marginBottom: '4px',
            }}
          >
            manager / hooks /{' '}
            <button
              onClick={() => void navigate('/hooks')}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--ink-3)',
                cursor: 'pointer',
                padding: 0,
                fontSize: '11px',
                fontFamily: 'var(--font-mono)',
                textDecoration: 'underline',
              }}
            >
              ← back
            </button>
          </div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0, letterSpacing: '-.01em' }}>
            {editId != null ? 'Edit hook' : 'New hook'}
            {form.isDirty && (
              <span
                style={{
                  marginLeft: '10px',
                  padding: '2px 8px',
                  fontSize: '11px',
                  background: 'var(--warn-soft)',
                  border: '1px solid #4a3a1f',
                  borderRadius: '999px',
                  color: 'var(--warn)',
                  fontWeight: 400,
                  fontFamily: 'var(--font-mono)',
                  verticalAlign: 'middle',
                }}
              >
                unsaved
              </span>
            )}
          </h1>
        </div>
      </div>

      {/* Main content + right rail */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 300px',
          gap: '16px',
          alignItems: 'start',
        }}
      >
        {/* Wizard form (steps + navigation) */}
        <HookBuilderForm {...form} editId={editId} />

        {/* Right rail: Live JSON preview (T10-6) */}
        <div
          style={{
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-3)',
            overflow: 'hidden',
            position: 'sticky',
            top: '14px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 14px',
              borderBottom: '1px solid var(--border)',
            }}
          >
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ink-0)' }}>
              settings.json preview
            </span>
            {form.isDirty && (
              <span
                style={{
                  padding: '1px 6px',
                  fontSize: '10px',
                  background: 'var(--warn-soft)',
                  border: '1px solid #4a3a1f',
                  borderRadius: '999px',
                  color: 'var(--warn)',
                }}
              >
                unsaved
              </span>
            )}
          </div>
          <div style={{ padding: '10px' }}>
            <JsonPreview value={form.previewConfig} data-testid="live-json-preview" maxLines={40} />
          </div>
          <div
            style={{
              padding: '8px 14px',
              borderTop: '1px solid var(--border-soft)',
              fontSize: '10.5px',
              color: 'var(--ink-3)',
            }}
          >
            Updates live as you change fields
          </div>
        </div>
      </div>
    </div>
  )
}
