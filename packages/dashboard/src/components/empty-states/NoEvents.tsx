/**
 * NoEvents — empty state for the LiveFeed component.
 * Shown only when confirmed no events (not during SSE connecting phase).
 */
import { PulseDot } from '../animations/PulseDot'

export interface NoEventsProps {
  /** True when connected and truly no events; false if still connecting. */
  confirmed?: boolean
  'data-testid'?: string
}

export function NoEvents({ confirmed = true, 'data-testid': testId }: NoEventsProps) {
  if (!confirmed) return null

  return (
    <div
      data-testid={testId}
      style={{
        padding: '24px',
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '10px',
      }}
    >
      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
        <PulseDot status="live" size={6} />
        <PulseDot status="live" size={6} />
        <PulseDot status="live" size={6} />
      </div>
      <p
        data-testid={testId != null ? `${testId}-text` : 'no-events-text'}
        style={{
          margin: 0,
          fontSize: '12px',
          color: 'var(--ink-3)',
          fontFamily: 'var(--font-mono)',
        }}
      >
        Waiting for first event…
      </p>
    </div>
  )
}
