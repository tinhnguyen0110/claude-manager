/**
 * SessionCard — reusable session card primitive (Sprint 52A — T52A-1).
 *
 * Replaces the inline SessionCard in ActiveSessionsCards.tsx.
 *
 * Props:
 *   session: Session       — base session data from API
 *   variant: 'comfortable' | 'compact'  — layout density
 *   liveOverlay?:          — SSE-tracked live fields (only passed by ActiveSessionsCards)
 *     { lastEvent, lastEventAt, tasksDone, tasksTotal }
 *   onClick?: () => void   — optional click handler (defaults to navigate if not provided)
 *
 * Design: renders 3-col grid (icon | content | stats), matches template s01.
 * data-testid: session-card-{session.id}
 */
import { useNavigate } from 'react-router-dom'
import type { Session } from '../api/client'
import { formatProjectName, formatCurrency } from '../lib/format'
import { formatDuration, formatAgo } from '../lib/session-format'
import { StatusIndicator } from './StatusIndicator'
import { Icon } from '../Shell'
import { TokenCounter } from './animations/TokenCounter'
import { PulseDot } from './animations/PulseDot'

export interface LiveOverlay {
  lastEvent: string
  lastEventAt: number
  tasksDone: number
  tasksTotal: number
}

export interface SessionCardProps {
  session: Session
  variant?: 'comfortable' | 'compact'
  /** SSE-tracked live fields — only provided by ActiveSessionsCards */
  liveOverlay?: LiveOverlay
  onClick?: () => void
}

export function SessionCard({
  session,
  variant = 'comfortable',
  liveOverlay,
  onClick,
}: SessionCardProps) {
  const navigate = useNavigate()
  const handleClick = onClick ?? (() => navigate(`/sessions/${session.id}`))

  const tokensTotal = session.tokenInputTotal + session.tokenOutputTotal
  const isLive = session.status === 'active'
  const projectName = formatProjectName(session.projectPath)
  const duration = formatDuration(session.startedAt, session.endedAt)

  // Task progress: prefer SSE-tracked overlay, fall back to API fields
  const tasksDone = liveOverlay?.tasksDone ?? session.taskDoneCount ?? 0
  const tasksTotal = liveOverlay?.tasksTotal ?? session.taskCount ?? 0
  const taskPct = tasksTotal > 0 ? (tasksDone / tasksTotal) * 100 : 0

  const isCompact = variant === 'compact'

  return (
    <div
      data-testid={`session-card-${session.id}`}
      style={{
        display: 'grid',
        gridTemplateColumns: isCompact ? '1fr auto' : 'auto 1fr auto',
        gap: isCompact ? '10px' : '14px',
        padding: isCompact ? '8px 12px' : '12px 14px',
        alignItems: 'center',
        opacity: !isLive ? 0.55 : 1,
        transition: 'opacity 0.3s',
        cursor: 'pointer',
      }}
      onClick={handleClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') handleClick()
      }}
    >
      {/* Icon slot — only in comfortable variant */}
      {!isCompact && (
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: '6px',
            background: 'var(--bg-3)',
            border: '1px solid var(--border)',
            display: 'grid',
            placeItems: 'center',
            color: 'var(--accent)',
            flexShrink: 0,
          }}
        >
          <Icon name="terminal" size={16} />
        </div>
      )}

      {/* Content */}
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '2px' }}>
          <span style={{ fontWeight: 600, fontSize: isCompact ? '12px' : '13px' }}>
            {projectName}
          </span>
          {session.gitBranch && (
            <>
              <span style={{ color: 'var(--ink-3)', fontSize: '11px' }}>·</span>
              <span
                style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--ink-2)' }}
                data-testid={`session-branch-${session.id}`}
              >
                {session.gitBranch}
              </span>
            </>
          )}
          <PulseDot
            status={isLive ? 'live' : 'offline'}
            data-testid={`session-pulse-${session.id}`}
          />
          <StatusIndicator
            status={isLive ? 'online' : 'offline'}
            label={isLive ? 'live' : 'ended'}
            compact
          />
        </div>

        {/* Sub-line: id + last event (comfortable only) */}
        {!isCompact && (
          <div style={{ fontSize: '11.5px', color: 'var(--ink-2)', display: 'flex', gap: '8px' }}>
            <span
              style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--ink-3)' }}
            >
              {session.id.slice(0, 12)}
            </span>
            {liveOverlay != null && (
              <>
                <span style={{ color: 'var(--ink-4)' }}>›</span>
                <span>{liveOverlay.lastEvent}</span>
                <span style={{ color: 'var(--ink-3)' }}>
                  · {formatAgo(liveOverlay.lastEventAt)}
                </span>
              </>
            )}
          </div>
        )}

        {/* Task progress bar (comfortable only) */}
        {!isCompact && (
          <div style={{ marginTop: '8px', maxWidth: '220px' }}>
            <div
              style={{
                height: '4px',
                background: 'var(--bg-4)',
                borderRadius: '999px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${taskPct}%`,
                  background: 'var(--accent)',
                  borderRadius: '999px',
                  transition: 'width 0.3s',
                }}
              />
            </div>
            <div
              style={{
                fontSize: '10.5px',
                color: 'var(--ink-3)',
                marginTop: '3px',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {tasksDone}/{tasksTotal > 0 ? tasksTotal : '?'} tasks
            </div>
          </div>
        )}
      </div>

      {/* Stats panel */}
      <div
        style={{
          textAlign: 'right',
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
          alignItems: 'flex-end',
        }}
      >
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: isCompact ? '13px' : '16px',
            fontWeight: 600,
          }}
        >
          <TokenCounter value={tokensTotal} data-testid={`session-tokens-${session.id}`} />
        </div>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--ink-3)' }}>
          {(session.costEstimate ?? 0) > 0 ? `${formatCurrency(session.costEstimate)} · ` : ''}
          {duration}
        </div>
        {!isCompact && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              navigate(`/sessions/${session.id}`)
            }}
            data-testid={`session-open-${session.id}`}
            style={{
              padding: '3px 8px',
              fontSize: '11px',
              background: 'var(--bg-3)',
              color: 'var(--ink-1)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '3px',
            }}
          >
            Open <Icon name="chev" size={11} />
          </button>
        )}
      </div>
    </div>
  )
}
