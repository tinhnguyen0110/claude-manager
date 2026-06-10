/**
 * PreviewStep — Step 6: Review + Save (Sprint 56B T56B-2 extraction).
 */
import type { HookEvent, ExecType, ActionType } from './buildHookConfig'

export interface PreviewStepProps {
  event: HookEvent
  matcher: string
  execType: ExecType
  actionType: ActionType
  hookName: string
  savedScriptPath: string | null
  isSaving: boolean
  isSuccess: boolean
  saveError: string | null
  editId: string | null
  onHookNameChange: (v: string) => void
}

export function PreviewStep({
  event,
  matcher,
  execType,
  actionType,
  hookName,
  savedScriptPath,
  isSaving,
  isSuccess,
  saveError,
  editId,
  onHookNameChange,
}: PreviewStepProps) {
  return (
    <section data-testid="step-preview">
      <h2 style={{ margin: '0 0 12px', fontSize: '14px', fontWeight: 600 }}>Review and save</h2>

      {/* Hook name */}
      <div style={{ marginBottom: '14px' }}>
        <label
          style={{
            display: 'block',
            fontSize: '11.5px',
            color: 'var(--ink-2)',
            marginBottom: '4px',
          }}
        >
          Hook name
        </label>
        <input
          data-testid="hook-name-input"
          type="text"
          value={hookName}
          onChange={(e) => onHookNameChange(e.target.value)}
          placeholder={`${event.toLowerCase()}-hook`}
          style={{
            width: '100%',
            padding: '7px 10px',
            fontSize: '13px',
            fontFamily: 'var(--font-mono)',
            background: 'var(--bg-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            color: 'var(--ink-0)',
            boxSizing: 'border-box',
          }}
        />
      </div>

      {/* Summary */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '90px 1fr',
          gap: '4px 8px',
          fontSize: '12px',
          fontFamily: 'var(--font-mono)',
          background: 'var(--bg-1)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-2)',
          padding: '10px 12px',
          marginBottom: '14px',
        }}
      >
        <span style={{ color: 'var(--ink-3)' }}>event</span>
        <span style={{ color: 'var(--ink-1)' }}>{event}</span>
        <span style={{ color: 'var(--ink-3)' }}>matcher</span>
        <span style={{ color: 'var(--ink-1)' }}>{matcher}</span>
        <span style={{ color: 'var(--ink-3)' }}>execType</span>
        <span style={{ color: 'var(--ink-1)' }}>{execType}</span>
        <span style={{ color: 'var(--ink-3)' }}>actionType</span>
        <span style={{ color: 'var(--ink-1)' }}>{actionType}</span>
      </div>

      {/* Save success */}
      {isSuccess && (
        <div
          data-testid="save-success"
          style={{
            padding: '10px 12px',
            background: 'var(--ok-soft)',
            border: '1px solid #2a4a2c',
            borderRadius: 'var(--r-2)',
            fontSize: '12px',
            color: 'var(--ok)',
            marginBottom: '12px',
          }}
        >
          ✓ {editId != null ? 'Hook updated' : 'Hook saved'}.
          {savedScriptPath != null ? (
            <>
              {' '}
              Script deployed to{' '}
              <code
                style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--ink-1)' }}
              >
                {savedScriptPath}
              </code>
            </>
          ) : execType === 'script' ? (
            ' Script stored in DB (deploy pending BE T10-5 atomic write).'
          ) : null}{' '}
          Redirecting to hooks list…
        </div>
      )}

      {/* Script deploy info */}
      {execType === 'script' && !isSuccess && (
        <div
          style={{
            fontSize: '11.5px',
            color: 'var(--ink-3)',
            padding: '8px 12px',
            background: 'var(--bg-1)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-2)',
            marginBottom: '12px',
          }}
        >
          Save writes script to{' '}
          <code style={{ fontFamily: 'var(--font-mono)', fontSize: '10.5px' }}>
            ~/.ccm/hooks/custom-&lt;id&gt;.sh
          </code>{' '}
          and registers in{' '}
          <code style={{ fontFamily: 'var(--font-mono)', fontSize: '10.5px' }}>settings.json</code>{' '}
          atomically.
        </div>
      )}

      {saveError != null && (
        <div
          data-testid="save-error"
          style={{
            padding: '8px 12px',
            background: 'var(--err-soft)',
            border: '1px solid var(--err)',
            borderRadius: 'var(--r-2)',
            fontSize: '12px',
            color: 'var(--err)',
            marginBottom: '12px',
          }}
        >
          {saveError}
        </div>
      )}

      {/* Restart notice */}
      <div
        style={{
          padding: '8px 12px',
          background: 'var(--warn-soft)',
          border: '1px solid #4a3a1f',
          borderRadius: 'var(--r-2)',
          fontSize: '11.5px',
          color: 'var(--warn)',
          marginBottom: '14px',
        }}
      >
        ↺ Restart Claude Code for this hook to take effect.
      </div>
    </section>
  )
}
