/**
 * KV — key-value pair display row (Sprint 60 T60-2 extraction).
 */

export interface KVProps {
  label: string
  value: React.ReactNode
  testId: string
}

export function KV({ label, value, testId }: KVProps) {
  return (
    <div
      data-testid={testId}
      style={{
        display: 'grid',
        gridTemplateColumns: '160px 1fr',
        alignItems: 'center',
        fontSize: '12px',
      }}
    >
      <span style={{ color: 'var(--ink-2)' }}>{label}</span>
      <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--ink-1)' }}>{value}</span>
    </div>
  )
}
