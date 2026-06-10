interface PlaceholderProps {
  title: string
  screenId: string
}

export function Placeholder({ title, screenId }: PlaceholderProps) {
  return (
    <div
      data-testid={`screen-${screenId}`}
      style={{
        padding: '18px 22px 28px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      }}
    >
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
            ccm / <span style={{ color: 'var(--ink-2)' }}>{title.toLowerCase()}</span>
          </div>
          <h1
            style={{
              fontSize: '18px',
              fontWeight: 600,
              margin: 0,
              letterSpacing: '-.01em',
            }}
          >
            {title}
          </h1>
        </div>
      </div>
      <div
        style={{
          color: 'var(--ink-3)',
          fontFamily: 'var(--font-mono)',
          fontSize: '12px',
          padding: '32px',
          textAlign: 'center',
          background: 'var(--bg-2)',
          border: '1px dashed var(--border-strong)',
          borderRadius: 'var(--r-3)',
        }}
      >
        {screenId} — coming in a future sprint
      </div>
    </div>
  )
}
