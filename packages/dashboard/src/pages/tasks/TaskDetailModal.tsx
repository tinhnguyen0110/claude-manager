/**
 * TaskDetailModal — task detail popup (Sprint 54 T54-2 extraction).
 * Extracted verbatim from TaskBoard.tsx. Behavior preserved exactly.
 */
import { useNavigate } from 'react-router-dom'
import type { ProjectTask } from '../../api/client'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import { absTime } from './task-format'

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending',
  in_progress: 'In Progress',
  done: 'Done',
  blocked: 'Blocked',
  deleted: 'Deleted',
}

interface TaskDetailModalProps {
  task: ProjectTask
  onClose: () => void
}

export function TaskDetailModal({ task, onClose }: TaskDetailModalProps) {
  const navigate = useNavigate()
  useEscapeKey(onClose)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={task.title}
      data-testid="task-detail-panel"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.55)',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--r-3)',
          padding: '20px',
          maxWidth: '480px',
          width: '90vw',
          boxShadow: 'var(--sh-2)',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: '15px',
              fontWeight: 600,
              color: 'var(--ink-0)',
              lineHeight: 1.3,
            }}
          >
            {task.title}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--ink-3)',
              cursor: 'pointer',
              fontSize: '18px',
              flexShrink: 0,
            }}
          >
            ✕
          </button>
        </div>

        {/* Description */}
        {task.description && (
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--ink-1)', lineHeight: 1.6 }}>
            {task.description}
          </p>
        )}

        {/* Metadata grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '100px 1fr',
            gap: '6px 10px',
            fontSize: '12px',
          }}
        >
          {[
            ['Status', STATUS_LABEL[task.status] ?? task.status],
            ['Started', absTime(task.startedAt)],
            ['Completed', absTime(task.completedAt)],
            ['Tool calls', String(task.toolCallCount)],
            ['Session', task.sessionId.slice(0, 16) + '…'],
          ].map(([k, v]) => (
            <div key={k} style={{ display: 'contents' }}>
              <span style={{ color: 'var(--ink-3)', fontWeight: 500 }}>{k}</span>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--ink-1)',
                  fontSize: '11.5px',
                }}
              >
                {v}
              </span>
            </div>
          ))}
        </div>

        {/* Action links */}
        <div
          style={{
            display: 'flex',
            gap: '8px',
            borderTop: '1px solid var(--border-soft)',
            paddingTop: '12px',
          }}
        >
          <button
            data-testid="detail-open-session"
            onClick={() => {
              void navigate(`/sessions/${task.sessionId}`)
              onClose()
            }}
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: 'var(--accent)',
              color: '#1a0d07',
              border: '1px solid var(--accent-deep)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            Open session →
          </button>
          <button
            data-testid="detail-view-timeline"
            onClick={() => {
              void navigate(`/timeline/${task.sessionId}`)
              onClose()
            }}
            style={{
              padding: '6px 14px',
              fontSize: '12px',
              background: 'var(--bg-3)',
              color: 'var(--ink-1)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
            }}
          >
            View timeline →
          </button>
        </div>
      </div>
    </div>
  )
}
