/**
 * ProvidersHeader — page header + Import/New buttons (Sprint 85 T85-FE-1 extraction).
 * Extracted from ProvidersManager.tsx.
 * Preserves: provider-import-btn, new-provider-btn, providers-summary data-testids.
 */
interface ProvidersHeaderProps {
  profileCount: number
  activeCount: number
  onImportClick: () => void
  onNewClick: () => void
}

export function ProvidersHeader({
  profileCount,
  activeCount,
  onImportClick,
  onNewClick,
}: ProvidersHeaderProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        paddingBottom: '14px',
        marginBottom: '16px',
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
          manager / claude settings /{' '}
          <span style={{ color: 'var(--ink-2)' }}>provider profiles</span>
        </div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0, letterSpacing: '-.01em' }}>
          Model provider config
        </h1>
        <p
          data-testid="providers-summary"
          style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}
        >
          {profileCount} profile{profileCount !== 1 ? 's' : ''} ·{' '}
          <strong>{activeCount} active</strong> · Switch between API endpoints without editing JSON
        </p>
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          data-testid="provider-import-btn"
          onClick={onImportClick}
          style={{
            padding: '6px 12px',
            fontSize: '12px',
            background: 'var(--bg-3)',
            color: 'var(--ink-2)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
          }}
        >
          ↓ Import from settings.json
        </button>
        <button
          onClick={onNewClick}
          data-testid="new-provider-btn"
          style={{
            padding: '6px 14px',
            fontSize: '12px',
            background: 'var(--accent)',
            color: 'var(--bg-0)',
            border: 'none',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
            fontWeight: 500,
          }}
        >
          + New profile
        </button>
      </div>
    </div>
  )
}
