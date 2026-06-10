/**
 * NoTasks — empty state for the TaskKanban when session has no tasks yet.
 */

export interface NoTasksProps {
  'data-testid'?: string
}

export function NoTasks({ 'data-testid': testId }: NoTasksProps) {
  return (
    <div
      data-testid={testId}
      style={{
        padding: '24px',
        textAlign: 'center',
        color: 'var(--ink-3)',
        fontSize: '12px',
        fontFamily: 'var(--font-mono)',
      }}
    >
      No tasks yet.
      <br />
      <span style={{ color: 'var(--ink-4)', fontSize: '11px' }}>
        Tasks appear here as Claude plans and executes work.
      </span>
    </div>
  )
}
