/**
 * TimelineToolBreakdown — tool call count sidebar (Sprint 53A T53A-2 extraction).
 * Extracted from Timeline.tsx (was ToolBreakdown). Behavior preserved exactly.
 * Shows aggregated tool counts from timeline events (not from /tool-calls API).
 */
import { useMemo } from 'react'
import type { TimelineEntry } from '../../api/client'
import { eventTypeOf, payloadOf } from './timeline-format'

interface TimelineToolBreakdownProps {
  events: TimelineEntry[]
}

export function TimelineToolBreakdown({ events }: TimelineToolBreakdownProps) {
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of events) {
      if (eventTypeOf(e) === 'tool_call') {
        const name = String(payloadOf(e)['toolName'] ?? 'tool')
        m.set(name, (m.get(name) ?? 0) + 1)
      }
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [events])
  const max = counts.reduce((m, [, n]) => Math.max(m, n), 0)

  if (counts.length === 0) {
    return (
      <div
        data-testid="tool-breakdown-empty"
        style={{ color: 'var(--ink-3)', fontSize: '11.5px', fontStyle: 'italic' }}
      >
        No tool calls in this session.
      </div>
    )
  }

  return (
    <div
      data-testid="tool-breakdown"
      style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}
    >
      {counts.map(([name, count]) => (
        <div
          key={name}
          data-testid={`tool-breakdown-${name.toLowerCase()}`}
          style={{
            display: 'grid',
            gridTemplateColumns: '60px 1fr 32px',
            alignItems: 'center',
            gap: '8px',
            fontSize: '11px',
            fontFamily: 'var(--font-mono)',
          }}
        >
          <span style={{ color: 'var(--ink-2)' }}>{name}</span>
          <span
            style={{
              height: '8px',
              borderRadius: '999px',
              background: 'var(--bg-4)',
              overflow: 'hidden',
            }}
          >
            <span
              style={{
                display: 'block',
                height: '100%',
                width: `${(count / max) * 100}%`,
                background: 'var(--accent)',
              }}
            />
          </span>
          <span style={{ textAlign: 'right', color: 'var(--ink-1)' }}>{count}</span>
        </div>
      ))}
    </div>
  )
}
