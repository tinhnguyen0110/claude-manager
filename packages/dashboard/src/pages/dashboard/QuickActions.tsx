/**
 * QuickActions — page-level action buttons (Sprint 25A: + New session, All projects, refresh).
 */
import { useState, useCallback } from 'react'
import { Icon } from '../../Shell'

export interface QuickActionsProps {
  'data-testid'?: string
}

export function QuickActions({ 'data-testid': testId }: QuickActionsProps) {
  const [copied, setCopied] = useState(false)

  const handleCopyClaudeCommand = useCallback(async () => {
    try {
      await navigator.clipboard.writeText('claude')
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard API unavailable — silently fail
    }
  }, [])

  return (
    <div data-testid={testId} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
      {/* All projects filter — visual-only for now */}
      <button
        data-testid={testId != null ? `${testId}-all-projects` : 'qa-all-projects'}
        title="Filter by project"
        style={{
          padding: '5px 11px',
          fontSize: '12px',
          background: 'var(--bg-3)',
          color: 'var(--ink-2)',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--r-2)',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
        }}
      >
        <Icon name="filter" size={12} /> All projects
      </button>

      {/* Refresh */}
      <button
        onClick={() => window.location.reload()}
        data-testid={testId != null ? `${testId}-refresh` : 'qa-refresh'}
        title="Refresh dashboard"
        style={{
          padding: '5px',
          background: 'var(--bg-3)',
          color: 'var(--ink-1)',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--r-2)',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
        }}
      >
        <Icon name="refresh" size={12} />
      </button>

      {/* + New session (copy claude command) */}
      <button
        onClick={() => void handleCopyClaudeCommand()}
        data-testid={testId != null ? `${testId}-copy-claude` : 'qa-copy-claude'}
        title="Copy 'claude' command to clipboard"
        style={{
          padding: '5px 11px',
          fontSize: '12px',
          background: copied ? 'var(--ok-soft)' : 'var(--accent)',
          color: copied ? 'var(--ok)' : '#1a0d07',
          border: `1px solid ${copied ? '#2a4a2c' : 'var(--accent-deep)'}`,
          borderRadius: 'var(--r-2)',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          fontWeight: 600,
          transition: 'background 0.15s, color 0.15s',
        }}
      >
        {copied ? <Icon name="check" size={12} /> : <Icon name="plus" size={12} />}
        {copied ? 'Copied!' : '+ New session'}
      </button>
    </div>
  )
}
