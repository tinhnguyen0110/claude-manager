/**
 * MatcherInput — Step 2: regex tool matcher with live preview (Sprint 56B T56B-2 extraction).
 * Sprint 61A T61A-7: Added matcher mode hint below input.
 */
import { detectMatcherMode } from './buildHookConfig'

export interface MatcherInputProps {
  matcher: string
  matcherPreview: string[] | null
  onChange: (v: string) => void
}

const MODE_LABEL: Record<'all' | 'exact' | 'regex', string> = {
  all: '∗ Matches all tools',
  exact: '= Exact name match',
  regex: '~ Regex pattern',
}
const MODE_COLOR: Record<'all' | 'exact' | 'regex', string> = {
  all: 'var(--ok)',
  exact: 'var(--accent)',
  regex: 'var(--ink-2)',
}

export function MatcherInput({ matcher, matcherPreview, onChange }: MatcherInputProps) {
  const mode = matcherPreview !== null ? detectMatcherMode(matcher) : null

  return (
    <section data-testid="step-matcher">
      <h2 style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: 600 }}>
        Tool name matcher (regex)
      </h2>
      <p style={{ margin: '0 0 12px', fontSize: '12px', color: 'var(--ink-2)' }}>
        Which tool names should trigger this hook? Use <code>.*</code> to match all.
      </p>
      <input
        data-testid="matcher-input"
        type="text"
        value={matcher}
        onChange={(e) => onChange(e.target.value)}
        placeholder=".*"
        style={{
          width: '100%',
          padding: '8px 10px',
          fontSize: '13px',
          fontFamily: 'var(--font-mono)',
          background: 'var(--bg-1)',
          border: `1px solid ${matcherPreview === null ? 'var(--err)' : 'var(--border-strong)'}`,
          borderRadius: 'var(--r-2)',
          color: 'var(--ink-0)',
          boxSizing: 'border-box',
        }}
      />

      {/* T61A-7: Matcher mode hint */}
      {mode !== null && (
        <div
          data-testid="matcher-mode-hint"
          style={{
            fontSize: '11px',
            color: MODE_COLOR[mode],
            marginTop: '5px',
            fontWeight: 500,
          }}
        >
          {MODE_LABEL[mode]}
        </div>
      )}

      {matcherPreview === null ? (
        <div
          data-testid="matcher-error"
          style={{
            fontSize: '11.5px',
            color: 'var(--err)',
            marginTop: '6px',
            fontFamily: 'var(--font-mono)',
          }}
        >
          Invalid regex
        </div>
      ) : (
        <div
          data-testid="matcher-preview"
          style={{ fontSize: '11.5px', color: 'var(--ink-2)', marginTop: '8px' }}
        >
          Matches (from common tools):{' '}
          {matcherPreview.length === 0 ? (
            <span style={{ color: 'var(--warn)' }}>none</span>
          ) : (
            <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--ok)' }}>
              {matcherPreview.join(', ')}
            </span>
          )}
        </div>
      )}
    </section>
  )
}
