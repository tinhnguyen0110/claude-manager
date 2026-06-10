/**
 * PreviewCard — live preview + stdin fields help (Sprint 64 T64-5 + T64-6).
 * Shows mock preview output and collapsible inline help for stdin JSON fields.
 */
import { useState } from 'react'
import { MOCK_STDIN_JSON, STDIN_FIELDS } from './statusline-presets'

export interface PreviewCardProps {
  configType: 'command' | 'none'
  command: string
}

const MOCK_PREVIEW = '📁 my-app · 🤖 claude-sonnet-4-6 · 23% ctx · $0.042'

export function PreviewCard({ configType, command }: PreviewCardProps) {
  const [showHelp, setShowHelp] = useState(false)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* T64-5: Preview */}
      <div>
        <div
          style={{
            fontSize: '11px',
            fontWeight: 600,
            color: 'var(--ink-3)',
            textTransform: 'uppercase',
            letterSpacing: '.05em',
            marginBottom: '8px',
          }}
        >
          Preview
        </div>
        <div
          data-testid="statusline-preview"
          style={{
            background: '#0d0d0d',
            border: '1px solid #333',
            borderRadius: 'var(--r-2)',
            padding: '8px 12px',
            fontFamily: 'var(--font-mono)',
            fontSize: '11.5px',
            minHeight: '36px',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          {configType === 'none' ? (
            <span style={{ color: '#555', fontStyle: 'italic' }}>(disabled)</span>
          ) : !command.trim() ? (
            <span style={{ color: '#555', fontStyle: 'italic' }}>(enter a command to preview)</span>
          ) : (
            <span style={{ color: '#c8c8c8' }}>{MOCK_PREVIEW}</span>
          )}
        </div>
        <div
          style={{ marginTop: '6px', fontSize: '10.5px', color: 'var(--ink-4)', lineHeight: 1.5 }}
        >
          Mock preview — actual output depends on your command and environment.
        </div>
      </div>

      {/* Mock stdin JSON */}
      {configType === 'command' && command.trim() && (
        <div>
          <div
            style={{
              fontSize: '10.5px',
              fontWeight: 600,
              color: 'var(--ink-3)',
              textTransform: 'uppercase',
              letterSpacing: '.06em',
              marginBottom: '4px',
            }}
          >
            Mock stdin (example)
          </div>
          <pre
            style={{
              margin: 0,
              padding: '8px 10px',
              background: 'var(--bg-1)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
              fontFamily: 'var(--font-mono)',
              fontSize: '10px',
              color: 'var(--ink-3)',
              overflowX: 'auto',
              whiteSpace: 'pre',
              maxHeight: '120px',
              overflowY: 'auto',
            }}
          >
            {JSON.stringify(MOCK_STDIN_JSON, null, 2)}
          </pre>
        </div>
      )}

      {/* T64-6: Collapsible stdin fields help */}
      <div>
        <button
          data-testid="statusline-fields-help-toggle"
          onClick={() => setShowHelp((v) => !v)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '5px',
            padding: 0,
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            fontSize: '11px',
            fontWeight: 600,
            color: 'var(--ink-3)',
            textTransform: 'uppercase',
            letterSpacing: '.05em',
          }}
        >
          <span>{showHelp ? '▼' : '▶'}</span>
          <span>Stdin fields</span>
        </button>

        {showHelp && (
          <div
            data-testid="statusline-fields-help"
            style={{
              marginTop: '6px',
              padding: '10px 12px',
              background: 'var(--bg-1)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            {STDIN_FIELDS.map((f) => (
              <div key={f.field} style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <code
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '10.5px',
                      color: 'var(--accent)',
                      background: 'var(--accent-soft)',
                      padding: '0 4px',
                      borderRadius: 'var(--r-1)',
                    }}
                  >
                    .{f.field}
                  </code>
                  <span
                    style={{
                      fontSize: '10px',
                      color: 'var(--ink-4)',
                      fontFamily: 'var(--font-mono)',
                    }}
                  >
                    {f.type}
                  </span>
                  <span
                    style={{
                      fontSize: '10px',
                      color: 'var(--ink-4)',
                      fontFamily: 'var(--font-mono)',
                    }}
                  >
                    e.g. {f.example}
                  </span>
                </div>
                <div style={{ fontSize: '10.5px', color: 'var(--ink-3)', paddingLeft: '4px' }}>
                  {f.description}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
