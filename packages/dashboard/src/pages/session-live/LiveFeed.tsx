/**
 * LiveFeed — chronological event stream with auto-scroll-to-bottom.
 *
 * Sprint 52B additions:
 *   T52B-7: Failed tool_call events rendered with red background + left border + ✕ prefix
 *   T52B-8: Auto-scroll lock toggle — default ON; toggle button top-right; "↓ N new" indicator
 *   T52B-9: Click event row → expand inline full event.data JSON; click again to collapse
 *           Only one expanded at a time (managed by expandedIndex state).
 */
import { useEffect, useRef, useState } from 'react'
import type { SseRawEvent } from '../../hooks/useSSE'
import { Icon } from '../../Shell'
import { NoEvents } from '../../components/empty-states/NoEvents'

// ─── Event rendering ──────────────────────────────────────────────────────────

const TOOL_COLORS: Record<string, string> = {
  bash: 'var(--c-bash)',
  edit: 'var(--c-edit)',
  read: 'var(--c-read)',
  glob: 'var(--c-glob)',
  web: 'var(--c-web)',
  task: 'var(--c-task)',
}

// SSE event shape from server: { type, atMs, sessionId?, payload: <hook-body> }.
function payloadOf(data: unknown): Record<string, unknown> {
  if (data == null || typeof data !== 'object') return {}
  const d = data as Record<string, unknown>
  const p = d['payload']
  if (p != null && typeof p === 'object') return p as Record<string, unknown>
  return d
}

/** T52B-7: true when a tool_call event has errored/failed */
function isErrorEvent(event: SseRawEvent): boolean {
  if (event.type !== 'tool_call') return false
  const p = payloadOf(event.data)
  const status = String(p['status'] ?? '')
  return status === 'error' || status === 'failed'
}

function EventKindBadge({ type, data }: { type: string; data: unknown }) {
  const p = payloadOf(data)
  const toolName = String(p['toolName'] ?? '').toLowerCase()
  const color = TOOL_COLORS[toolName] ?? 'var(--ink-2)'

  if (type === 'tool_call') {
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
          fontFamily: 'var(--font-mono)',
          fontSize: '11px',
          padding: '1px 6px',
          borderRadius: 'var(--r-1)',
          background: 'var(--bg-3)',
          border: '1px solid var(--border)',
        }}
      >
        <span style={{ width: '6px', height: '6px', borderRadius: '1px', background: color }} />
        {toolName || 'tool'}
      </span>
    )
  }
  if (type === 'task_changed') {
    return (
      <span
        style={{
          padding: '1px 6px',
          borderRadius: '999px',
          fontSize: '10.5px',
          background: 'var(--accent-soft)',
          border: '1px solid var(--accent-line)',
          color: 'var(--accent)',
          fontFamily: 'var(--font-mono)',
        }}
      >
        <Icon name="board" size={9} /> task
      </span>
    )
  }
  if (type === 'plan_changed') {
    return (
      <span
        style={{
          padding: '1px 6px',
          borderRadius: '999px',
          fontSize: '10.5px',
          background: 'var(--info-soft)',
          border: '1px solid #1f3a4a',
          color: 'var(--info)',
          fontFamily: 'var(--font-mono)',
        }}
      >
        <Icon name="plan" size={9} /> plan
      </span>
    )
  }
  if (type === 'session_started' || type === 'session_ended') {
    return (
      <span
        style={{
          padding: '1px 6px',
          borderRadius: '999px',
          fontSize: '10.5px',
          background: 'var(--bg-4)',
          border: '1px solid var(--border-strong)',
          color: 'var(--ink-2)',
          fontFamily: 'var(--font-mono)',
        }}
      >
        session
      </span>
    )
  }
  return (
    <span style={{ fontSize: '10.5px', color: 'var(--ink-3)', fontFamily: 'var(--font-mono)' }}>
      {type}
    </span>
  )
}

function eventText(event: SseRawEvent): string {
  const p = payloadOf(event.data)
  const toolName = String(p['toolName'] ?? '')
  const status = String(p['status'] ?? '')
  const input = (p['toolInput'] ?? p['input']) as Record<string, unknown> | undefined

  if (event.type === 'tool_call') {
    if (status === 'success' || status === 'error' || status === 'failed') {
      return `${toolName} ${status}`
    }
    const arg0 = input != null ? Object.values(input)[0] : undefined
    return `${toolName}(${arg0 != null ? String(arg0).slice(0, 60) : '…'})`
  }
  if (event.type === 'task_changed') {
    const task = p['task'] as Record<string, unknown> | undefined
    return String(task?.['title'] ?? p['title'] ?? p['status'] ?? event.type)
  }
  if (event.type === 'plan_changed') {
    const content = p['content']
    return content != null ? String(content).slice(0, 80) : 'plan updated'
  }
  if (event.type === 'session_started') return 'Session started'
  if (event.type === 'session_ended') return 'Session ended'
  return event.type
}

// ─── LiveFeed component ───────────────────────────────────────────────────────

export interface LiveFeedProps {
  events: SseRawEvent[]
  sessionId: string
  connected?: 'connecting' | 'connected' | 'disconnected' | 'failed'
  'data-testid'?: string
}

const MAX_FEED_EVENTS = 50

export function LiveFeed({ events, sessionId, connected, 'data-testid': testId }: LiveFeedProps) {
  const listRef = useRef<HTMLDivElement>(null)
  const [userScrolledUp, setUserScrolledUp] = useState(false)
  // T52B-8: auto-scroll lock toggle (default ON = auto-scroll enabled)
  const [autoScroll, setAutoScroll] = useState(true)
  // Track new events that arrived while locked
  const [newWhileLocked, setNewWhileLocked] = useState(0)
  const prevEventCountRef = useRef(0)
  // T52B-9: which event index is expanded (null = none)
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null)

  // Session-filtered + limited events
  const feedEvents = events
    .filter((e) => {
      const d = (e.data ?? {}) as Record<string, unknown>
      const eSessionId = String(d['sessionId'] ?? '')
      return eSessionId === sessionId || eSessionId === ''
    })
    .slice(-MAX_FEED_EVENTS)

  // Track new events while auto-scroll is locked
  useEffect(() => {
    if (!autoScroll && feedEvents.length > prevEventCountRef.current) {
      setNewWhileLocked((n) => n + (feedEvents.length - prevEventCountRef.current))
    }
    prevEventCountRef.current = feedEvents.length
  }, [feedEvents.length, autoScroll])

  // Sticky-bottom: auto-scroll when enabled and not manually scrolled up
  useEffect(() => {
    if (!autoScroll || userScrolledUp || listRef.current == null) return
    listRef.current.scrollTop = listRef.current.scrollHeight
  }, [feedEvents.length, autoScroll, userScrolledUp])

  const handleScroll = () => {
    const el = listRef.current
    if (el == null) return
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 20
    setUserScrolledUp(!atBottom)
  }

  function jumpToLatest() {
    setUserScrolledUp(false)
    if (listRef.current != null) listRef.current.scrollTop = listRef.current.scrollHeight
  }

  function toggleAutoScroll() {
    const next = !autoScroll
    setAutoScroll(next)
    if (next) {
      // Re-enabling: clear counter + jump to bottom
      setNewWhileLocked(0)
      jumpToLatest()
    }
  }

  return (
    <div
      data-testid={testId}
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 14px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <h3
          style={{
            margin: 0,
            fontSize: '12px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Icon name="activity" size={12} /> Live event feed
        </h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span
            style={{ fontSize: '10.5px', color: 'var(--ink-3)', fontFamily: 'var(--font-mono)' }}
          >
            {feedEvents.length} events · SSE
          </span>
          {/* T52B-8: auto-scroll toggle */}
          <button
            data-testid="live-feed-autoscroll-toggle"
            onClick={toggleAutoScroll}
            aria-pressed={autoScroll ? 'true' : 'false'}
            title={
              autoScroll ? 'Auto-scroll ON — click to lock' : 'Auto-scroll OFF — click to resume'
            }
            style={{
              padding: '2px 8px',
              fontSize: '10.5px',
              fontFamily: 'var(--font-mono)',
              background: autoScroll ? 'var(--ok-soft)' : 'var(--bg-3)',
              color: autoScroll ? 'var(--ok)' : 'var(--ink-3)',
              border: `1px solid ${autoScroll ? '#2a4a2c' : 'var(--border)'}`,
              borderRadius: 'var(--r-1)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            {autoScroll ? '↓ Auto' : `↓ ${newWhileLocked > 0 ? `${newWhileLocked} new` : 'Locked'}`}
          </button>
        </div>
      </div>

      {/* Scroll-jump-to-bottom banner (when user scrolled up manually) */}
      {userScrolledUp && autoScroll && (
        <div
          style={{
            padding: '4px 14px',
            background: 'var(--bg-3)',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '11px',
            color: 'var(--ink-3)',
          }}
        >
          <span>Scrolled up — new events may not be visible</span>
          <button
            onClick={jumpToLatest}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--info)',
              cursor: 'pointer',
              fontSize: '11px',
            }}
          >
            Jump to latest ↓
          </button>
        </div>
      )}

      {/* Event list */}
      <div
        ref={listRef}
        onScroll={handleScroll}
        data-testid={testId != null ? `${testId}-list` : 'live-feed-list'}
        style={{ maxHeight: '340px', overflowY: 'auto' }}
      >
        {feedEvents.length === 0 ? (
          <NoEvents
            confirmed={connected === 'connected' || connected === undefined}
            data-testid={testId != null ? `${testId}-empty` : 'live-feed-empty'}
          />
        ) : (
          feedEvents.map((evt, i) => {
            const time = new Date(evt.receivedAt).toLocaleTimeString(undefined, { hour12: false })
            const isLive = i === feedEvents.length - 1
            const isError = isErrorEvent(evt)
            const isExpanded = expandedIndex === i

            function handleRowClick(e: React.MouseEvent) {
              // Don't intercept clicks on child buttons/links
              if (
                (e.target as HTMLElement).closest('button') != null ||
                (e.target as HTMLElement).closest('a') != null
              ) {
                return
              }
              setExpandedIndex(isExpanded ? null : i)
            }

            return (
              <div
                key={`${evt.id ?? i}-${i}`}
                data-testid={isError ? 'live-event-error' : `feed-event-${i}`}
                style={{
                  borderTop: i > 0 ? '1px solid var(--border-soft)' : 'none',
                  // T52B-7: error styling
                  background: isError
                    ? 'var(--err-soft)'
                    : isLive
                      ? 'var(--accent-soft)'
                      : 'transparent',
                  borderLeft: isError ? '3px solid var(--err)' : 'none',
                  cursor: 'pointer',
                }}
                onClick={handleRowClick}
              >
                {/* Main event row */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'auto auto 1fr auto',
                    gap: '12px',
                    padding: '8px 14px',
                    alignItems: 'center',
                  }}
                >
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '10.5px',
                      color: 'var(--ink-3)',
                    }}
                  >
                    {time}
                  </span>
                  <EventKindBadge type={evt.type} data={evt.data} />
                  <span
                    style={{
                      fontSize: '12px',
                      color: isError ? 'var(--err)' : 'var(--ink-1)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {/* T52B-7: ✕ prefix for error events */}
                    {isError && <span style={{ marginRight: '4px' }}>✕</span>}
                    {eventText(evt)}
                  </span>
                  {isLive && !isError && (
                    <span
                      style={{
                        padding: '1px 5px',
                        borderRadius: '999px',
                        fontSize: '10px',
                        background: 'var(--ok-soft)',
                        border: '1px solid #2a4a2c',
                        color: 'var(--ok)',
                      }}
                    >
                      ●
                    </span>
                  )}
                </div>

                {/* T52B-9: Expanded JSON payload */}
                {isExpanded && (
                  <div
                    data-testid="live-event-expanded"
                    style={{
                      padding: '8px 14px 10px',
                      borderTop: '1px solid var(--border-soft)',
                      background: 'var(--bg-1)',
                    }}
                  >
                    <pre
                      style={{
                        margin: 0,
                        fontSize: '11px',
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--ink-2)',
                        overflowX: 'auto',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-all',
                      }}
                    >
                      {JSON.stringify(evt.data, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
