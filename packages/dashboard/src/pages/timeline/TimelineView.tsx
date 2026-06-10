/**
 * TimelineView — session detail view for /timeline/:id (Sprint 53A T53A-2 extraction).
 * Orchestrates: TimelineChart + TimelineScrubber + TimelineFeed + TimelineToolBreakdown
 *               + TimelineToolBars (new T53A-6).
 *
 * T53A-10: bar click → seekMs to bar's createdAt + highlight corresponding feed event.
 * T53A-11: URL ?at= sync delegated to useTimelineState.
 */
import { useState, useMemo, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { client, CcmOfflineError } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { Icon } from '../../Shell'
import { eventTypeOf, formatRelative } from './timeline-format'
import { useTimelineState } from './useTimelineState'
import { TimelineChart } from './TimelineChart'
import { TimelineScrubber } from './TimelineScrubber'
import { TimelineFeed } from './TimelineFeed'
import { TimelineToolBreakdown } from './TimelineToolBreakdown'
import { TimelineToolBars } from './TimelineToolBars'
import { TimelineDeviations } from './TimelineDeviations'

interface TimelineViewProps {
  sessionId: string
}

export function TimelineView({ sessionId }: TimelineViewProps) {
  const sessionQ = useQuery({
    queryKey: qk.sessions.detail(sessionId),
    queryFn: async () => (await client.sessions.get(sessionId)).data,
  })
  const timelineQ = useQuery({
    queryKey: qk.sessions.timeline(sessionId),
    queryFn: async () => (await client.sessions.timeline(sessionId)).data,
  })

  const session = sessionQ.data
  const events = useMemo(() => timelineQ.data ?? [], [timelineQ.data])

  const t0 = events[0]?.atMs ?? session?.startedAt ?? 0
  const tEnd =
    events[events.length - 1]?.atMs ?? session?.endedAt ?? session?.startedAt ?? Date.now()
  const durationMs = Math.max(tEnd - t0, 1)

  const { cursorMs, playing, speed, seekMs, setPlaying, setSpeed } = useTimelineState(
    sessionId,
    durationMs,
  )

  // T53A-10: highlighted event index (feed flash on bar click), clears after 2s
  const [highlightedIdx, setHighlightedIdx] = useState<number | null>(null)

  function handleBarClick(relMs: number) {
    setPlaying(false)
    seekMs(relMs)
    // Find the event closest to this timestamp
    const targetMs = t0 + relMs
    let closestIdx: number | null = null
    let closestDiff = Infinity
    events.forEach((e, i) => {
      const diff = Math.abs(e.atMs - targetMs)
      if (diff < closestDiff) {
        closestDiff = diff
        closestIdx = i
      }
    })
    setHighlightedIdx(closestIdx)
    setTimeout(() => setHighlightedIdx(null), 2000)
  }

  // Error/offline/loading states
  if (sessionQ.error instanceof CcmOfflineError || timelineQ.error instanceof CcmOfflineError) {
    return (
      <div data-testid="screen-timeline" style={{ padding: '18px 22px' }}>
        <h1 style={{ fontSize: '15px', margin: 0 }}>Timeline</h1>
        <div
          data-testid="timeline-offline"
          style={{
            marginTop: '14px',
            padding: '10px 14px',
            background: 'var(--err-soft)',
            border: '1px solid var(--err)',
            borderRadius: 'var(--r-2)',
            color: 'var(--err)',
            fontSize: '12px',
          }}
        >
          CCM server unreachable.
        </div>
      </div>
    )
  }

  if (sessionQ.error != null) {
    return (
      <div data-testid="screen-timeline" style={{ padding: '18px 22px' }}>
        <h1 style={{ fontSize: '15px', margin: 0 }}>Timeline</h1>
        <div
          data-testid="timeline-not-found"
          style={{
            marginTop: '14px',
            padding: '10px 14px',
            background: 'var(--bg-3)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            color: 'var(--ink-2)',
            fontSize: '12px',
          }}
        >
          Session not found. <Link to="/timeline">← back to picker</Link>
        </div>
      </div>
    )
  }

  if (sessionQ.isLoading || timelineQ.isLoading || session == null) {
    return (
      <div data-testid="screen-timeline" style={{ padding: '18px 22px' }}>
        <h1 style={{ fontSize: '15px', margin: 0 }}>Timeline</h1>
        <div data-testid="timeline-loading" style={{ color: 'var(--ink-3)', fontSize: '12px' }}>
          Loading…
        </div>
      </div>
    )
  }

  // Events visible up to current cursor
  const visible = events.filter((e) => e.atMs - t0 <= cursorMs)
  // Map highlightedIdx (full events) to visible index
  const highlightedVisibleIdx =
    highlightedIdx != null
      ? visible.findIndex((_, i) => {
          const fullIdx = events.indexOf(visible[i]!)
          return fullIdx === highlightedIdx
        })
      : null

  return (
    <div data-testid="screen-timeline" style={{ padding: '18px 22px 28px' }}>
      <header style={{ marginBottom: '14px' }}>
        <h1 style={{ fontSize: '15px', margin: 0 }}>Timeline</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12px' }}>
          <Link to="/timeline" style={{ color: 'var(--ink-3)' }}>
            ← all sessions
          </Link>
          {' / '}
          <strong>{(session.projectPath ?? 'unknown').split('/').pop()}</strong>{' '}
          <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--ink-3)' }}>
            {sessionId.slice(0, 16)}
          </span>
          {' · '}
          <span data-testid="timeline-event-count">{events.length} events</span>
          {' · '}
          <span data-testid="timeline-duration">{formatRelative(durationMs)}</span>
        </p>
      </header>

      {/* Chart */}
      <div
        data-testid="timeline-chart-section"
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          padding: '10px 8px 4px',
          marginBottom: '12px',
        }}
      >
        <TimelineChart
          events={events}
          cursorMs={cursorMs}
          durationMs={durationMs}
          onSeekMs={(ms) => {
            setPlaying(false)
            seekMs(ms)
          }}
        />
      </div>

      {/* Tool bars (new Sprint 53A feature) */}
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          padding: '10px 14px',
          marginBottom: '12px',
        }}
      >
        <h3
          style={{
            margin: '0 0 8px',
            fontSize: '11px',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            color: 'var(--ink-2)',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <Icon name="activity" size={10} /> Tool call timeline
        </h3>
        <TimelineToolBars session={session} onSeekTo={handleBarClick} />
      </div>

      {/* Scrubber */}
      <TimelineScrubber
        cursorMs={cursorMs}
        durationMs={durationMs}
        playing={playing}
        speed={speed}
        onSeek={(ms) => {
          setPlaying(false)
          seekMs(ms)
        }}
        onPlay={() => {
          if (cursorMs >= durationMs) seekMs(0)
          setPlaying(!playing)
        }}
        onRestart={() => {
          seekMs(0)
          setPlaying(false)
        }}
        onEnd={() => {
          seekMs(durationMs)
          setPlaying(false)
        }}
        onSpeedChange={setSpeed}
      />

      {/* Body grid: event feed + sidebar */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 240px', gap: '14px' }}>
        <TimelineFeed
          events={events}
          visible={visible}
          t0={t0}
          highlightedEventIdx={highlightedVisibleIdx}
        />

        <aside
          data-testid="timeline-side"
          style={{
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-3)',
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          <div>
            <h3
              style={{
                margin: '0 0 8px',
                fontSize: '11px',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--ink-2)',
              }}
            >
              Tool calls
            </h3>
            <TimelineToolBreakdown events={events} />
          </div>
          {/* T61D-2: Deviations list */}
          <div>
            <h3
              style={{
                margin: '0 0 8px',
                fontSize: '11px',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--ink-2)',
              }}
            >
              Deviations
            </h3>
            <TimelineDeviations
              sessionId={sessionId}
              sessionStart={t0}
              onSeekTo={(relMs) => {
                setPlaying(false)
                seekMs(relMs)
              }}
            />
          </div>

          <div>
            <h3
              style={{
                margin: '0 0 8px',
                fontSize: '11px',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--ink-2)',
              }}
            >
              Tokens
            </h3>
            <div style={{ fontSize: '11.5px', color: 'var(--ink-2)' }}>
              <div>
                In: <strong>{session.tokenInputTotal.toLocaleString()}</strong>
              </div>
              <div>
                Out: <strong>{session.tokenOutputTotal.toLocaleString()}</strong>
              </div>
              <div style={{ marginTop: '6px', color: 'var(--ink-3)', fontSize: '10.5px' }}>
                Per-event token attribution lands in a later sprint — chart shows cumulative event
                count for v0.1.
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
