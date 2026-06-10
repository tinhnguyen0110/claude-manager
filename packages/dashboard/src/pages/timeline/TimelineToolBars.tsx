/**
 * TimelineToolBars — horizontal tool call timeline bars (Sprint 53A T53A-6..10).
 *
 * Fetches /api/tracing/sessions/:id/tool-calls. For each call, renders a
 * horizontal bar proportional to duration.
 *
 * Duration: uses durationMs when populated (Sprint 69 backfill: 3756 rows, avg 3383ms);
 * falls back to sequential gap (nextCall.createdAt - thisCall.createdAt) for orphan rows
 * or very recent unresolved calls. Tooltip distinguishes real vs sequential.
 * Sprint 53A T53A-4 discovery (all null at time). Sprint 69 T69-5 update.
 *
 * T53A-7: Bar color by status (success=green, error=red, pending=yellow).
 * T53A-8: Tooltip on hover (toolName, approx duration, status, outputPreview).
 * T53A-9: Empty state when 0 tool calls.
 * T53A-10: Click bar → onSeekTo(createdAt - sessionStart) callback.
 */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Session } from '../../api/client'
import { client } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { computeBarMetrics, formatDurationShort, toolBarColor } from './timeline-format'

interface TimelineToolBarsProps {
  session: Session
  /** Called when user clicks a bar — seek cursor to (createdAt - sessionStart) ms */
  onSeekTo?: (relMs: number) => void
}

// ─── Tooltip ─────────────────────────────────────────────────────────────────

interface TooltipData {
  x: number
  y: number
  toolName: string
  status: string
  approxDurationMs: number
  /** T69-5: true = real durationMs from DB; false = sequential approximation */
  isSequential: boolean
  outputPreview: string
}

function BarTooltip({ tip }: { tip: TooltipData }) {
  // T69-5: show source of duration — real vs sequential
  const durationLabel = tip.isSequential
    ? `~${formatDurationShort(tip.approxDurationMs)} (sequential)`
    : `${formatDurationShort(tip.approxDurationMs)}`

  return (
    <div
      data-testid="tool-bar-tooltip"
      style={{
        position: 'fixed',
        left: tip.x + 12,
        top: tip.y - 8,
        background: 'var(--bg-1)',
        border: '1px solid var(--border-strong)',
        borderRadius: 'var(--r-2)',
        padding: '6px 10px',
        fontSize: '11px',
        fontFamily: 'var(--font-mono)',
        color: 'var(--ink-1)',
        zIndex: 100,
        pointerEvents: 'none',
        maxWidth: '280px',
        boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
      }}
    >
      <div style={{ fontWeight: 600 }}>{tip.toolName}</div>
      <div style={{ color: 'var(--ink-3)', marginTop: '2px' }}>
        {tip.status} · {durationLabel}
      </div>
      {tip.outputPreview && (
        <div
          style={{
            color: 'var(--ink-2)',
            marginTop: '4px',
            borderTop: '1px solid var(--border-soft)',
            paddingTop: '4px',
            fontSize: '10.5px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {tip.outputPreview.slice(0, 80)}
          {tip.outputPreview.length > 80 ? '…' : ''}
        </div>
      )}
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export function TimelineToolBars({ session, onSeekTo }: TimelineToolBarsProps) {
  const [tooltip, setTooltip] = useState<TooltipData | null>(null)

  const sessionStart = session.startedAt
  const sessionEnd = session.endedAt ?? Date.now()

  const { data, isLoading, isError } = useQuery({
    queryKey: qk.sessions.toolCalls(session.id),
    queryFn: async () => (await client.sessions.toolCalls(session.id)).data,
  })

  const toolCalls = data?.items ?? []

  // Compute bar metrics (position + width) for each tool call
  const metrics = computeBarMetrics(toolCalls, sessionStart, sessionEnd)

  if (isLoading) {
    return (
      <div
        data-testid="tool-bars-loading"
        style={{ color: 'var(--ink-3)', fontSize: '12px', padding: '8px 0' }}
      >
        Loading tool calls…
      </div>
    )
  }

  if (isError) {
    return (
      <div
        data-testid="tool-bars-error"
        style={{ color: 'var(--err)', fontSize: '12px', padding: '8px 0' }}
      >
        Failed to load tool calls.
      </div>
    )
  }

  if (toolCalls.length === 0) {
    return (
      <div
        data-testid="tool-bars-empty"
        style={{
          padding: '16px',
          textAlign: 'center',
          color: 'var(--ink-3)',
          fontSize: '12px',
          fontStyle: 'italic',
        }}
      >
        No tool calls yet in this session.
      </div>
    )
  }

  return (
    <div data-testid="tool-bars-container" style={{ position: 'relative', padding: '8px 0' }}>
      {/* Bar track */}
      <div
        style={{
          position: 'relative',
          height: `${toolCalls.length * 20}px`,
          background: 'var(--bg-3)',
          borderRadius: 'var(--r-1)',
          overflow: 'visible',
        }}
      >
        {toolCalls.map((tc, i) => {
          const m = metrics[i]
          if (m == null) return null
          const color = toolBarColor(tc.status)
          const top = i * 20 + 2

          return (
            <button
              key={tc.id}
              data-testid={`tool-bar-${tc.id}`}
              title={
                m.isSequential
                  ? `${tc.toolName} — ${tc.status} — ~${formatDurationShort(m.approxDurationMs)} (sequential)`
                  : `${tc.toolName} — ${tc.status} — ${formatDurationShort(m.approxDurationMs)}`
              }
              onClick={() => {
                if (onSeekTo != null) {
                  onSeekTo(tc.createdAt - sessionStart)
                }
              }}
              onMouseEnter={(e) => {
                setTooltip({
                  x: e.clientX,
                  y: e.clientY,
                  toolName: tc.toolName,
                  status: tc.status,
                  approxDurationMs: m.approxDurationMs,
                  isSequential: m.isSequential,
                  outputPreview: tc.outputPreview ?? '',
                })
              }}
              onMouseMove={(e) => {
                setTooltip((prev) =>
                  prev != null ? { ...prev, x: e.clientX, y: e.clientY } : null,
                )
              }}
              onMouseLeave={() => setTooltip(null)}
              style={{
                position: 'absolute',
                left: `${m.xPct}%`,
                width: `${m.widthPct}%`,
                top,
                height: '16px',
                borderRadius: '3px',
                background: color,
                border: 'none',
                cursor: 'pointer',
                opacity: 0.85,
                transition: 'opacity 0.1s',
                padding: 0,
                minWidth: '4px',
              }}
              onFocus={() => {
                setTooltip({
                  x: 0,
                  y: 0,
                  toolName: tc.toolName,
                  status: tc.status,
                  approxDurationMs: m.approxDurationMs,
                  isSequential: m.isSequential,
                  outputPreview: tc.outputPreview ?? '',
                })
              }}
              onBlur={() => setTooltip(null)}
              aria-label={`${tc.toolName} ${tc.status} tool call`}
            />
          )
        })}
      </div>

      {/* Tooltip */}
      {tooltip != null && <BarTooltip tip={tooltip} />}
    </div>
  )
}
