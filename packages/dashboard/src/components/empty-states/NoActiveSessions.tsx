/**
 * NoActiveSessions — empty state for the active sessions list.
 * Only shown when data is confirmed empty (not during loading).
 */
import { useCallback, useState } from 'react'
import { Icon } from '../../Shell'

export interface NoActiveSessionsProps {
  'data-testid'?: string
}

export function NoActiveSessions({ 'data-testid': testId }: NoActiveSessionsProps) {
  const [copied, setCopied] = useState(false)

  const copyCommand = useCallback(async () => {
    try {
      await navigator.clipboard.writeText('claude')
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // ignore clipboard errors
    }
  }, [])

  return (
    <div
      data-testid={testId}
      style={{
        padding: '32px 24px',
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '12px',
      }}
    >
      <div style={{ color: 'var(--ink-4)', marginBottom: '4px' }}>
        <Icon name="terminal" size={32} />
      </div>
      <p style={{ margin: 0, fontSize: '13px', fontWeight: 500, color: 'var(--ink-1)' }}>
        No active sessions
      </p>
      <p
        style={{
          margin: 0,
          fontSize: '12px',
          color: 'var(--ink-3)',
          maxWidth: '28ch',
          lineHeight: '1.5',
        }}
      >
        Run a Claude Code command to start tracing a session here.
      </p>
      <button
        onClick={() => void copyCommand()}
        data-testid={testId != null ? `${testId}-copy` : 'no-sessions-copy'}
        style={{
          padding: '5px 12px',
          fontSize: '12px',
          fontFamily: 'var(--font-mono)',
          background: copied ? 'var(--ok-soft)' : 'var(--bg-3)',
          color: copied ? 'var(--ok)' : 'var(--ink-2)',
          border: `1px solid ${copied ? '#2a4a2c' : 'var(--border-strong)'}`,
          borderRadius: 'var(--r-2)',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
        }}
      >
        {copied ? <Icon name="check" size={12} /> : <Icon name="copy" size={12} />}
        {copied ? 'Copied!' : 'claude'}
      </button>
      <p style={{ margin: 0, fontSize: '11px', color: 'var(--ink-4)' }}>
        Copy command to clipboard, then run in a project directory.
      </p>
    </div>
  )
}
