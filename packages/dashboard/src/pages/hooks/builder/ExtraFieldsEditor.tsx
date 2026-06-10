/**
 * ExtraFieldsEditor — Sprint 61A T61A-5..11.
 * Additional fields injected below the execution step:
 *   T61A-5: `if` permission rule input
 *   T61A-6: timeout number input
 *   T61A-8: async + asyncRewake + shell (command type only)
 *   T61A-10: statusMessage text input
 *   T61A-11: `once` checkbox
 */
import type { ExecType, HookExtraFields } from './buildHookConfig'

export interface ExtraFieldsEditorProps {
  execType: ExecType
  extra: HookExtraFields
  onChange: (partial: Partial<HookExtraFields>) => void
}

export function ExtraFieldsEditor({ execType, extra, onChange }: ExtraFieldsEditorProps) {
  const inputStyle: React.CSSProperties = {
    padding: '7px 10px',
    fontSize: '12.5px',
    background: 'var(--bg-1)',
    border: '1px solid var(--border-strong)',
    borderRadius: 'var(--r-2)',
    color: 'var(--ink-0)',
    boxSizing: 'border-box',
  }

  return (
    <div
      data-testid="extra-fields-editor"
      style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
    >
      {/* T61A-5: `if` permission rule */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <label
          htmlFor="hook-if-rule"
          style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
        >
          Permission rule{' '}
          <code
            style={{
              fontSize: '10.5px',
              background: 'var(--bg-3)',
              padding: '1px 4px',
              borderRadius: 'var(--r-1)',
            }}
          >
            if
          </code>{' '}
          <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(optional)</span>
        </label>
        <input
          id="hook-if-rule"
          data-testid="hook-if-input"
          type="text"
          value={extra.ifRule}
          onChange={(e) => onChange({ ifRule: e.target.value })}
          placeholder='e.g. "Bash(git *)" — only fire for git commands'
          style={{ ...inputStyle, width: '100%', fontFamily: 'var(--font-mono)', fontSize: '12px' }}
        />
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
          Restricts when this hook fires. Matches Claude Code permission syntax.
        </span>
      </div>

      {/* T61A-6: timeout */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <label
          htmlFor="hook-timeout"
          style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
        >
          Timeout (seconds){' '}
          <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(optional)</span>
        </label>
        <input
          id="hook-timeout"
          data-testid="hook-timeout-input"
          type="number"
          min="1"
          max="3600"
          value={extra.timeout}
          onChange={(e) => onChange({ timeout: e.target.value })}
          placeholder="default: 600"
          style={{ ...inputStyle, width: '120px', fontFamily: 'var(--font-mono)' }}
        />
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
          Leave blank to use the default (600s for command/script, 30s for prompt).
        </span>
      </div>

      {/* T61A-8: async + shell — command type only */}
      {(execType === 'command' || execType === 'script') && (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}>
              Shell{' '}
              <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>
                (optional, default: inherit)
              </span>
            </span>
            <div role="group" aria-label="Shell selection" style={{ display: 'flex', gap: '6px' }}>
              {(['', 'bash', 'powershell'] as const).map((sh) => (
                <label
                  key={sh || 'default'}
                  data-testid={`shell-option-${sh || 'default'}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '5px 10px',
                    background: extra.shell === sh ? 'var(--bg-3)' : 'var(--bg-1)',
                    border: `1px solid ${extra.shell === sh ? 'var(--accent-line, var(--border-strong))' : 'var(--border)'}`,
                    borderRadius: 'var(--r-2)',
                    cursor: 'pointer',
                    fontSize: '12px',
                  }}
                >
                  <input
                    type="radio"
                    name="hook-shell"
                    value={sh}
                    checked={extra.shell === sh}
                    onChange={() => onChange({ shell: sh })}
                  />
                  {sh === '' ? 'Default' : sh}
                </label>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}>
              Execution mode
            </span>
            <label
              data-testid="async-checkbox-label"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                cursor: 'pointer',
                fontSize: '12.5px',
              }}
            >
              <input
                data-testid="async-checkbox"
                type="checkbox"
                checked={extra.async}
                onChange={(e) => onChange({ async: e.target.checked })}
              />
              Async — don't block Claude while running
            </label>
            <label
              data-testid="async-rewake-checkbox-label"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                cursor: extra.async ? 'pointer' : 'not-allowed',
                fontSize: '12.5px',
                opacity: extra.async ? 1 : 0.45,
                paddingLeft: '16px',
              }}
            >
              <input
                data-testid="async-rewake-checkbox"
                type="checkbox"
                checked={extra.asyncRewake}
                disabled={!extra.async}
                onChange={(e) => extra.async && onChange({ asyncRewake: e.target.checked })}
              />
              Async Rewake — re-invoke Claude when done
            </label>
          </div>
        </>
      )}

      {/* T61A-10: statusMessage */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <label
          htmlFor="hook-status-message"
          style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
        >
          Status message <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(optional)</span>
        </label>
        <input
          id="hook-status-message"
          data-testid="hook-status-message-input"
          type="text"
          value={extra.statusMessage}
          onChange={(e) => onChange({ statusMessage: e.target.value })}
          placeholder="Running security check…"
          style={{ ...inputStyle, width: '100%' }}
        />
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
          Shown as a spinner message in Claude Code while this hook runs.
        </span>
      </div>

      {/* T61A-11: once */}
      <label
        data-testid="once-checkbox-label"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          cursor: 'pointer',
          fontSize: '12.5px',
        }}
      >
        <input
          data-testid="once-checkbox"
          type="checkbox"
          checked={extra.once}
          onChange={(e) => onChange({ once: e.target.checked })}
        />
        <span>
          Only fire once per session{' '}
          <span style={{ color: 'var(--ink-3)', fontSize: '11.5px' }}>
            (one-shot — skip on subsequent triggers)
          </span>
        </span>
      </label>
    </div>
  )
}
