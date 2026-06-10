/**
 * KanbanColumn — column wrapper with header, cards, empty state, skeleton (Sprint 54 T54-2).
 * Extracted from TaskBoard.tsx.
 *
 * Sprint 54 additions:
 *   T54-4: Column count badge — data-testid="col-count-{status}"
 *   T54-5: Per-column empty state — data-testid="col-empty-{status}"
 *   T54-6: Skeleton cards during loading — data-testid="task-skeleton"
 */
import type { ProjectTask } from '../../api/client'
import { TaskCard } from './TaskCard'

// ─── Skeleton card ────────────────────────────────────────────────────────────

function TaskSkeleton() {
  return (
    <div
      data-testid="task-skeleton"
      aria-busy="true"
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-2)',
        padding: '10px 12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      }}
    >
      <span
        className="skeleton"
        style={{ display: 'block', height: '13px', width: '75%', borderRadius: 'var(--r-1)' }}
      />
      <span
        className="skeleton"
        style={{ display: 'block', height: '11px', width: '90%', borderRadius: 'var(--r-1)' }}
      />
      <span
        className="skeleton"
        style={{
          display: 'block',
          height: '10px',
          width: '45%',
          borderRadius: 'var(--r-1)',
          marginTop: '2px',
        }}
      />
    </div>
  )
}

// ─── KanbanColumn ─────────────────────────────────────────────────────────────

export interface KanbanColumnProps {
  status: string
  label: string
  testId: string
  tasks: ProjectTask[]
  onCardClick: (t: ProjectTask) => void
  loading?: boolean
  focusedTaskId?: string | null
}

export function KanbanColumn({
  status,
  label,
  testId,
  tasks,
  onCardClick,
  loading = false,
  focusedTaskId,
}: KanbanColumnProps) {
  const accent =
    status === 'done'
      ? 'var(--ok)'
      : status === 'in_progress'
        ? 'var(--accent)'
        : status === 'blocked'
          ? 'var(--warn)'
          : 'var(--ink-3)'

  return (
    <div
      data-testid={testId}
      style={{
        flex: 1,
        background: 'var(--bg-1)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        display: 'flex',
        flexDirection: 'column',
        gap: 0,
        minHeight: '400px',
      }}
    >
      {/* Column header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 12px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-2)',
          borderRadius: 'var(--r-3) var(--r-3) 0 0',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: accent,
              flexShrink: 0,
            }}
          />
          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--ink-0)' }}>
            {label}
          </span>
        </div>
        {/* T54-4: Count badge with testid */}
        <span
          data-testid={`col-count-${status}`}
          style={{ fontSize: '10.5px', fontFamily: 'var(--font-mono)', color: 'var(--ink-3)' }}
        >
          {loading ? '…' : tasks.length}
        </span>
      </div>

      {/* Cards / skeleton / empty */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '8px',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
        }}
      >
        {loading ? (
          // T54-6: 3 skeleton cards during loading
          <>
            <TaskSkeleton />
            <TaskSkeleton />
            <TaskSkeleton />
          </>
        ) : tasks.length === 0 ? (
          // T54-5: Per-column empty state
          <div
            data-testid={`col-empty-${status}`}
            style={{
              padding: '20px',
              textAlign: 'center',
              color: 'var(--ink-3)',
              fontSize: '11.5px',
              fontStyle: 'italic',
            }}
          >
            No tasks here
          </div>
        ) : (
          tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              onClick={onCardClick}
              focused={focusedTaskId === task.id}
            />
          ))
        )}
      </div>
    </div>
  )
}
