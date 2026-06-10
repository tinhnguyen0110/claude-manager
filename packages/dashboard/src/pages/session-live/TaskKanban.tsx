/**
 * TaskKanban — read-only Kanban board for session tasks.
 * Columns: Pending / In Progress / Blocked / Done.
 * Data from React Query + SSE task_* events.
 */
import type { Task } from '../../api/client'
import { Icon } from '../../Shell'
import { NoTasks } from '../../components/empty-states/NoTasks'

type KanbanStatus = 'pending' | 'in_progress' | 'blocked' | 'done'

const COLUMN_CONFIG: { status: KanbanStatus; label: string; color: string }[] = [
  { status: 'pending', label: 'To do', color: 'var(--ink-3)' },
  { status: 'in_progress', label: 'In progress', color: 'var(--ok)' },
  { status: 'blocked', label: 'Blocked', color: 'var(--err)' },
  { status: 'done', label: 'Done', color: 'var(--ink-3)' },
]

function TaskCard({ task }: { task: Task }) {
  const isActive = task.status === 'in_progress'
  const isBlocked = task.status === 'blocked'

  return (
    <div
      data-testid={`task-card-${task.id}`}
      style={{
        background: isActive ? 'var(--bg-3)' : 'var(--bg-2)',
        border: `1px solid ${isActive ? 'var(--accent-line)' : isBlocked ? '#50272b' : 'var(--border)'}`,
        borderRadius: 'var(--r-2)',
        padding: '8px 9px',
        fontSize: '11.5px',
        color: 'var(--ink-1)',
        position: 'relative',
      }}
    >
      {isActive && (
        <span
          style={{
            position: 'absolute',
            top: '6px',
            right: '6px',
            padding: '1px 5px',
            borderRadius: '999px',
            fontSize: '10px',
            background: 'var(--ok-soft)',
            border: '1px solid #2a4a2c',
            color: 'var(--ok)',
          }}
        >
          active
        </span>
      )}
      <div
        style={{
          lineHeight: '1.35',
          marginRight: isActive ? '40px' : 0,
          fontWeight: isActive ? 500 : 400,
        }}
      >
        {task.title}
      </div>
      <div
        style={{
          marginTop: '6px',
          fontSize: '10px',
          fontFamily: 'var(--font-mono)',
          color: 'var(--ink-3)',
        }}
      >
        {task.toolCallCount > 0 ? `${task.toolCallCount} tool calls` : '—'}
      </div>
    </div>
  )
}

export interface TaskKanbanProps {
  tasks: Task[]
  'data-testid'?: string
}

export function TaskKanban({ tasks, 'data-testid': testId }: TaskKanbanProps) {
  const tasksByStatus: Record<KanbanStatus, Task[]> = {
    pending: [],
    in_progress: [],
    blocked: [],
    done: [],
  }

  for (const t of tasks) {
    const status = t.status as KanbanStatus
    if (status in tasksByStatus) {
      tasksByStatus[status].push(t)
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
          <Icon name="board" size={12} /> Tasks
        </h3>
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)', fontFamily: 'var(--font-mono)' }}>
          {tasks.length} total · {tasksByStatus.in_progress.length} active
        </span>
      </div>

      {tasks.length === 0 ? (
        <NoTasks data-testid={testId != null ? `${testId}-empty` : 'kanban-empty'} />
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '8px',
            padding: '10px',
          }}
        >
          {COLUMN_CONFIG.map(({ status, label, color }) => {
            const items = tasksByStatus[status]
            return (
              <div key={status} data-testid={`kanban-col-${status}`}>
                <div
                  style={{
                    fontSize: '10px',
                    textTransform: 'uppercase',
                    letterSpacing: '.08em',
                    color,
                    padding: '4px 4px 8px',
                    display: 'flex',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>{label}</span>
                  <span style={{ fontFamily: 'var(--font-mono)' }}>{items.length}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {items.map((t) => (
                    <TaskCard key={t.id} task={t} />
                  ))}
                  {items.length === 0 && (
                    <div
                      style={{
                        padding: '12px 4px',
                        fontSize: '10px',
                        color: 'var(--ink-4)',
                        fontFamily: 'var(--font-mono)',
                        textAlign: 'center',
                      }}
                    >
                      —
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
