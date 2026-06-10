/**
 * TimelineDeviations — Sprint 61D T61D-2.
 * Sidebar list of plan_changed events (deviations) with click-to-seek.
 *
 * Fetches /api/tracing/sessions/:id/events?eventType=plan_changed.
 * Each row: timestamp relative to session start + reason/label + badge.
 * Click → calls onSeekTo(relMs).
 */
import { useQuery } from '@tanstack/react-query'

interface TracingEventItem {
  id: number
  sessionId: string
  eventType: string
  payload: unknown
  createdAt: number
  byteOffset: number
  sourceJsonlPath: string | null
}

export interface TimelineDeviationsProps {
  sessionId: string
  sessionStart: number
  onSeekTo: (relMs: number) => void
}

type DeviationKind = 'plan' | 'warn' | 'concern'

interface DeviationRow {
  idx: number
  relMs: number
  label: string
  kind: DeviationKind
}

function extractKind(payload: unknown): DeviationKind {
  if (payload == null || typeof payload !== 'object') return 'plan'
  const p = payload as Record<string, unknown>
  const reason = String(p['reason'] ?? p['type'] ?? p['kind'] ?? '').toLowerCase()
  if (reason.includes('warn') || reason.includes('error')) return 'warn'
  if (reason.includes('concern') || reason.includes('risk')) return 'concern'
  return 'plan'
}

function extractLabel(payload: unknown, idx: number): string {
  if (payload == null || typeof payload !== 'object') return `Deviation ${idx + 1}`
  const p = payload as Record<string, unknown>
  return (
    String(p['reason'] ?? p['message'] ?? p['description'] ?? p['label'] ?? '') ||
    `Plan change ${idx + 1}`
  )
}

const KIND_STYLE: Record<
  DeviationKind,
  { bg: string; border: string; color: string; label: string }
> = {
  plan: {
    bg: 'var(--accent-soft)',
    border: 'var(--accent-line)',
    color: 'var(--accent)',
    label: 'plan',
  },
  warn: { bg: 'var(--warn-soft)', border: '#4a3a1f', color: 'var(--warn)', label: 'warn' },
  concern: { bg: 'var(--err-soft)', border: '#4a262a', color: 'var(--err)', label: 'concern' },
}

function formatRelMs(ms: number): string {
  const s = Math.floor(ms / 1000)
  const m = Math.floor(s / 60)
  const rem = s % 60
  if (m === 0) return `${s}s`
  return `${m}m${rem.toString().padStart(2, '0')}s`
}

export function TimelineDeviations({ sessionId, sessionStart, onSeekTo }: TimelineDeviationsProps) {
  const { data, isLoading, isError } = useQuery<{ items: TracingEventItem[] }>({
    queryKey: ['timeline', 'deviations', sessionId],
    queryFn: async () => {
      const res = await fetch(
        `/api/tracing/sessions/${encodeURIComponent(sessionId)}/events?eventType=plan_changed&limit=100`,
        { headers: { Accept: 'application/json' } },
      )
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const envelope = (await res.json()) as {
        success: boolean
        data: { items: TracingEventItem[] }
      }
      return envelope.data
    },
    staleTime: 30_000,
  })

  const rows: DeviationRow[] = (data?.items ?? []).map((item, idx) => ({
    idx,
    relMs: item.createdAt - sessionStart,
    label: extractLabel(item.payload, idx),
    kind: extractKind(item.payload),
  }))

  if (isLoading) {
    return (
      <div
        data-testid="timeline-deviations"
        style={{ fontSize: '11.5px', color: 'var(--ink-3)', fontStyle: 'italic' }}
      >
        Loading deviations…
      </div>
    )
  }

  if (isError) {
    return (
      <div
        data-testid="timeline-deviations"
        style={{ fontSize: '11.5px', color: 'var(--ink-3)', fontStyle: 'italic' }}
      >
        Deviations unavailable
      </div>
    )
  }

  if (rows.length === 0) {
    return (
      <div
        data-testid="timeline-deviations"
        style={{ fontSize: '11.5px', color: 'var(--ink-3)', fontStyle: 'italic' }}
      >
        No deviations recorded
      </div>
    )
  }

  return (
    <div
      data-testid="timeline-deviations"
      style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}
    >
      {rows.map((row) => {
        const style = KIND_STYLE[row.kind]
        return (
          <button
            key={row.idx}
            data-testid={`deviation-row-${row.idx}`}
            onClick={() => onSeekTo(Math.max(0, row.relMs))}
            title={`Seek to ${formatRelMs(row.relMs)}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '5px 8px',
              background: 'var(--bg-1)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              textAlign: 'left',
              width: '100%',
            }}
          >
            {/* T61D-5: kind badge */}
            <span
              style={{
                padding: '1px 5px',
                fontSize: '9.5px',
                fontWeight: 700,
                background: style.bg,
                border: `1px solid ${style.border}`,
                borderRadius: '999px',
                color: style.color,
                flexShrink: 0,
                textTransform: 'uppercase',
                letterSpacing: '.04em',
              }}
            >
              {style.label}
            </span>
            {/* Timestamp */}
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '10px',
                color: 'var(--ink-3)',
                flexShrink: 0,
              }}
            >
              {formatRelMs(row.relMs)}
            </span>
            {/* Label */}
            <span
              style={{
                fontSize: '11px',
                color: 'var(--ink-1)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                flex: 1,
              }}
            >
              {row.label}
            </span>
            <span style={{ fontSize: '10px', color: 'var(--ink-3)', flexShrink: 0 }}>→</span>
          </button>
        )
      })}
    </div>
  )
}
