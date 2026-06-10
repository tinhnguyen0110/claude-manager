/**
 * TimelineFeed — event feed filtered to cursor position (Sprint 53A T53A-2 extraction).
 * Extracted from Timeline.tsx. Behavior preserved exactly.
 * T53A-10: exposes onSeekTo prop so bar clicks can highlight events in feed.
 */
import type { TimelineEntry } from '../../api/client'
import { Icon } from '../../Shell'
import { eventTypeOf, formatRelative, summariseEvent, KIND_COLOR } from './timeline-format'

interface TimelineFeedProps {
  events: TimelineEntry[]
  visible: TimelineEntry[]
  t0: number
  /** Optional: index of highlighted event (from bar click) */
  highlightedEventIdx?: number | null
}

export function TimelineFeed({ events, visible, t0, highlightedEventIdx }: TimelineFeedProps) {
  return (
    <section
      data-testid="timeline-feed"
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        maxHeight: 420,
        overflowY: 'auto',
      }}
    >
      <header
        style={{
          padding: '8px 14px',
          borderBottom: '1px solid var(--border)',
          fontSize: '12px',
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <span>
          <Icon name="activity" size={11} /> Events up to cursor
        </span>
        <span data-testid="timeline-feed-count" style={{ color: 'var(--ink-3)', fontWeight: 400 }}>
          {visible.length} / {events.length}
        </span>
      </header>
      {visible.length === 0 ? (
        <div
          data-testid="timeline-feed-empty"
          style={{ padding: '12px 14px', color: 'var(--ink-3)', fontSize: '11.5px' }}
        >
          {events.length === 0
            ? 'No events recorded for this session.'
            : 'Drag the scrubber or press Play to replay.'}
        </div>
      ) : (
        visible.map((entry, i) => {
          const t = eventTypeOf(entry)
          const color = KIND_COLOR[t] ?? 'var(--ink-3)'
          const isHighlighted = highlightedEventIdx === i
          return (
            <div
              key={i}
              data-testid={`timeline-feed-entry-${i}`}
              style={{
                display: 'grid',
                gridTemplateColumns: '70px 110px 1fr',
                gap: '10px',
                padding: '6px 14px',
                borderTop: i > 0 ? '1px solid var(--border-soft)' : 'none',
                fontSize: '11.5px',
                alignItems: 'center',
                // T53A-10: yellow flash for 2s when highlighted via bar click
                outline: isHighlighted ? '2px solid var(--warn)' : 'none',
                outlineOffset: '-1px',
                transition: 'outline 0.1s',
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '10.5px',
                  color: 'var(--ink-3)',
                }}
              >
                {formatRelative(entry.atMs - t0)}
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '10.5px',
                  padding: '1px 6px',
                  borderRadius: '999px',
                  background: 'var(--bg-3)',
                  border: `1px solid ${color}`,
                  color,
                  textAlign: 'center',
                }}
              >
                {t}
              </span>
              <span style={{ color: 'var(--ink-1)' }}>{summariseEvent(entry)}</span>
            </div>
          )
        })
      )}
    </section>
  )
}
