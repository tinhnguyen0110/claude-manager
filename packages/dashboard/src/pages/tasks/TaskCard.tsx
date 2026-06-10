/**
 * TaskCard — kanban card primitive (Sprint 54 T54-2 extraction).
 * Extracted from TaskBoard.tsx.
 *
 * Sprint 54 additions:
 *   T54-10: Stale indicator — 2px left border var(--warn) when task age > 7 days
 *   T54-12: focused prop — shows var(--accent) outline for keyboard navigation
 */
import { useNavigate } from 'react-router-dom'
import type { ProjectTask } from '../../api/client'
import { relTime, taskDuration, truncate, ageDays } from './task-format'

export interface TaskCardProps {
  task: ProjectTask & { createdAt?: number }
  onClick: (t: ProjectTask) => void
  /** Keyboard nav focus state — renders accent outline */
  focused?: boolean
}

export function TaskCard({ task, onClick, focused = false }: TaskCardProps) {
  const navigate = useNavigate()
  const days = ageDays(task.createdAt)
  const isStale = days != null && days > 7
  const staleDays = days ?? 0

  return (
    <div
      data-testid={`task-card-${task.id}`}
      {...(focused ? { 'data-focused': 'true' } : {})}
      {...(isStale ? { 'data-testid-stale': `task-card-stale` } : {})}
      onClick={() => onClick(task)}
      title={isStale ? `Stale: created ${staleDays} days ago` : undefined}
      style={{
        background: 'var(--bg-2)',
        // Use individual border properties throughout — no shorthand — avoids React
        // "mixing shorthand and non-shorthand" warning when borderLeft differs for stale cards
        borderTop: '1px solid var(--border)',
        borderRight: '1px solid var(--border)',
        borderBottom: '1px solid var(--border)',
        borderLeft: isStale ? '2px solid var(--warn)' : '1px solid var(--border)',
        borderRadius: 'var(--r-2)',
        padding: '10px 12px',
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        // Hover + focus expressed via outline (avoids border mutation conflict)
        outline: focused ? '2px solid var(--accent)' : 'none',
        outlineOffset: focused ? '1px' : '0',
        transition: 'outline 80ms',
      }}
    >
      {/* Stale indicator testid anchor (separate from outer card testid) */}
      {isStale && (
        <span data-testid="task-card-stale" style={{ display: 'none' }} aria-hidden="true" />
      )}

      {/* Title */}
      <div style={{ fontWeight: 600, fontSize: '12.5px', color: 'var(--ink-0)', lineHeight: 1.3 }}>
        {task.title}
      </div>

      {/* Description */}
      {task.description && (
        <div style={{ fontSize: '11.5px', color: 'var(--ink-2)', lineHeight: 1.4 }}>
          {truncate(task.description, 80)}
        </div>
      )}

      {/* Footer row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
        {/* Session badge */}
        <button
          data-testid={`session-badge-${task.id}`}
          onClick={(e) => {
            e.stopPropagation()
            void navigate(`/sessions/${task.sessionId}`)
          }}
          style={{
            padding: '1px 6px',
            fontSize: '10px',
            fontFamily: 'var(--font-mono)',
            background: 'var(--bg-3)',
            border: '1px solid var(--border)',
            borderRadius: '999px',
            color: 'var(--ink-2)',
            cursor: 'pointer',
            transition: 'color 120ms',
          }}
          onMouseEnter={(e) => {
            ;(e.currentTarget as HTMLButtonElement).style.color = 'var(--accent)'
          }}
          onMouseLeave={(e) => {
            ;(e.currentTarget as HTMLButtonElement).style.color = 'var(--ink-2)'
          }}
        >
          Session: {task.sessionId.slice(0, 8)}
        </button>

        {/* Tool count pill */}
        {task.toolCallCount > 0 && (
          <span
            data-testid={`tools-${task.id}`}
            style={{
              padding: '1px 6px',
              fontSize: '10px',
              fontFamily: 'var(--font-mono)',
              background: 'var(--bg-3)',
              border: '1px solid var(--border)',
              borderRadius: '999px',
              color: 'var(--ink-2)',
              marginLeft: 'auto',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '3px',
            }}
          >
            ⚡ {task.toolCallCount}
          </span>
        )}

        {/* Duration */}
        <span
          data-testid={`dur-${task.id}`}
          style={{
            fontSize: '10.5px',
            color: 'var(--ink-3)',
            whiteSpace: 'nowrap',
            fontFamily: 'var(--font-mono)',
            marginLeft: task.toolCallCount > 0 ? '0' : 'auto',
          }}
        >
          {task.startedAt != null ? taskDuration(task) : relTime(task.startedAt)}
        </span>
      </div>
    </div>
  )
}
