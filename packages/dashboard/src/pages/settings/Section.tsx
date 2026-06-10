/**
 * Section — settings section wrapper (Sprint 60 T60-2 extraction).
 */

export interface SectionProps {
  title: string
  testId: string
  children: React.ReactNode
  tone?: 'danger'
}

export function Section({ title, testId, children, tone }: SectionProps) {
  const isDanger = tone === 'danger'
  return (
    <section
      data-testid={testId}
      style={{
        marginTop: '20px',
        padding: '14px 16px',
        background: 'var(--bg-2)',
        border: `1px solid ${isDanger ? 'var(--err)' : 'var(--border)'}`,
        borderRadius: 'var(--r-3)',
      }}
    >
      <h2
        style={{
          margin: '0 0 12px',
          fontSize: '12px',
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
          color: isDanger ? 'var(--err)' : 'var(--ink-2)',
          fontWeight: 600,
        }}
      >
        {title}
      </h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>{children}</div>
    </section>
  )
}
