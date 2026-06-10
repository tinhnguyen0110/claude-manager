/**
 * TaskBoard — Cross-session Kanban view (Sprint 17 T17-3 + T17-4 + T17-5).
 * Route: /tasks
 *
 * Sprint 54 T54-1..3: refactored from 915 LOC into thin orchestrator.
 * Sprint 54 features: count badges (T54-4), column empty states (T54-5),
 *   skeleton loading (T54-6), clear filters (T54-7), filter chips (T54-8),
 *   completion rate subtitle (T54-9), task age stale border (T54-10),
 *   cwd task counts (T54-11), keyboard nav j/k/Enter/slash (T54-12).
 *
 * Sub-components: packages/dashboard/src/pages/tasks/
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { client, CcmOfflineError, type ProjectTask } from '../api/client'
import { qk } from '../lib/queryClient'
import { KanbanColumn } from './tasks/KanbanColumn'
import { TaskDetailModal } from './tasks/TaskDetailModal'
import { TaskBoardFilters } from './tasks/TaskBoardFilters'
import { useTaskBoardFilters } from './tasks/useTaskBoardFilters'

// ─── Constants ────────────────────────────────────────────────────────────────

const COLUMNS: Array<{
  status: ProjectTask['status']
  label: string
  testId: string
}> = [
  { status: 'pending', label: 'Pending', testId: 'col-pending' },
  { status: 'in_progress', label: 'In Progress', testId: 'col-in-progress' },
  { status: 'blocked', label: 'Blocked', testId: 'col-blocked' },
  { status: 'done', label: 'Done', testId: 'col-done' },
]

const PAGE_SIZE = 200

// ─── TaskBoard ────────────────────────────────────────────────────────────────

export function TaskBoard() {
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = useTaskBoardFilters()
  const searchRef = useRef<HTMLInputElement>(null)

  // ── Detail modal state ────────────────────────────────────────────────────
  const [selectedTask, setSelectedTask] = useState<ProjectTask | null>(null)

  // ── T54-12: Keyboard nav focused card index (flat across all columns) ─────
  const [focusedCardIdx, setFocusedCardIdx] = useState<number>(-1)

  // ── Fetch cwds ────────────────────────────────────────────────────────────
  const { data: cwdsData } = useQuery({
    queryKey: qk.projects.cwds(),
    queryFn: async () => (await client.projects.cwds()).data.items,
  })

  const cwdItems = cwdsData ?? []
  const cwds = cwdItems.map((x) => x.cwd)
  const activeCwd = filters.cwdParam || cwds[0] || ''

  // Auto-select first cwd if none in URL
  useEffect(() => {
    if (!filters.cwdParam && cwds.length > 0 && cwds[0]) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.set('cwd', cwds[0]!)
          return next
        },
        { replace: true },
      )
    }
  }, [cwds, filters.cwdParam, setSearchParams])

  // ── Fetch tasks ───────────────────────────────────────────────────────────
  const { fromParam, toParam } = filters
  const queryParams = {
    cwd: activeCwd,
    ...(fromParam ? { from: new Date(fromParam).getTime() } : {}),
    ...(toParam ? { to: new Date(toParam).getTime() } : {}),
    limit: PAGE_SIZE,
    offset: 0,
  }

  const { data, isLoading, error } = useQuery({
    queryKey: qk.projects.tasks({ ...queryParams }),
    queryFn: async () => {
      if (!activeCwd) return { items: [], total: 0, hasMore: false }
      const res = await client.projects.tasks(queryParams)
      return res.data
    },
    enabled: true,
  })

  const isOffline = error instanceof CcmOfflineError
  const allTasks = data?.items ?? []

  // ── Client-side filter (status + search) ─────────────────────────────────
  const { statusParams, searchParam } = filters
  const activeStatuses =
    statusParams.length > 0 ? statusParams : ['pending', 'in_progress', 'blocked', 'done']

  const filteredTasks = useMemo(() => {
    let tasks = allTasks
    tasks = tasks.filter((t) => activeStatuses.includes(t.status))
    if (searchParam.trim()) {
      const q = searchParam.toLowerCase()
      tasks = tasks.filter((t) => t.title.toLowerCase().includes(q))
    }
    return tasks
  }, [allTasks, activeStatuses, searchParam])

  // Group by status
  const tasksByStatus = useMemo(() => {
    const map: Record<string, ProjectTask[]> = {
      pending: [],
      in_progress: [],
      blocked: [],
      done: [],
    }
    for (const task of filteredTasks) {
      const col = map[task.status]
      if (col) col.push(task)
    }
    return map
  }, [filteredTasks])

  // Flat ordered list (for keyboard nav)
  const allCards: ProjectTask[] = useMemo(
    () => COLUMNS.flatMap(({ status }) => tasksByStatus[status] ?? []),
    [tasksByStatus],
  )

  // T54-9: completion rate — uses API total (lifetime count, not filter-dependent)
  const completionRate = useMemo(() => {
    const total = data?.total ?? 0
    if (total === 0) return '—'
    const doneCount = allTasks.filter((t) => t.status === 'done').length
    return `${Math.round((doneCount / total) * 100)}%`
  }, [data?.total, allTasks])

  // Last activity relative time
  const lastActivity = useMemo(() => {
    const times = allTasks
      .map((t) => t.completedAt ?? t.startedAt)
      .filter((t): t is number => t != null)
    if (times.length === 0) return null
    const latest = Math.max(...times)
    const diff = Date.now() - latest
    if (diff < 60_000) return 'just now'
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`
    return `${Math.floor(diff / 86_400_000)}d ago`
  }, [allTasks])

  // T54-12: keyboard navigation
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      // Don't fire inside modal
      if (selectedTask != null) return
      const target = e.target as HTMLElement
      const inInput =
        target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT'

      if (e.key === '/' && !inInput) {
        e.preventDefault()
        searchRef.current?.focus()
        return
      }
      if (inInput) return

      if (e.key === 'j') {
        e.preventDefault()
        setFocusedCardIdx((i) => Math.min(i + 1, allCards.length - 1))
      } else if (e.key === 'k') {
        e.preventDefault()
        setFocusedCardIdx((i) => Math.max(i - 1, 0))
      } else if (e.key === 'Enter') {
        if (focusedCardIdx >= 0 && focusedCardIdx < allCards.length) {
          const card = allCards[focusedCardIdx]
          if (card) setSelectedTask(card)
        }
      }
    },
    [selectedTask, allCards, focusedCardIdx],
  )

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])

  // Reset focus on filter change
  useEffect(() => {
    setFocusedCardIdx(-1)
  }, [filteredTasks.length])

  const focusedTaskId = focusedCardIdx >= 0 ? (allCards[focusedCardIdx]?.id ?? null) : null

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div
      data-testid="screen-task-board"
      style={{
        padding: '18px 22px 28px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        height: '100%',
        boxSizing: 'border-box',
      }}
    >
      {/* Page header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          paddingBottom: '10px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div>
          <div
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              color: 'var(--ink-3)',
              marginBottom: '4px',
            }}
          >
            workspace / <span style={{ color: 'var(--ink-2)' }}>tasks</span>
          </div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0, letterSpacing: '-.01em' }}>
            Tasks
          </h1>
          {/* T54-9: completion rate + last activity in subtitle */}
          {data != null && (
            <p style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}>
              {data.total} task{data.total !== 1 ? 's' : ''} ·{' '}
              <span data-testid="task-completion-rate">{completionRate} complete</span>
              {lastActivity != null && ` · last activity ${lastActivity}`}
              {' · '}
              {activeCwd || 'no project selected'}
            </p>
          )}
        </div>
      </div>

      {/* Filter bar + chips */}
      <TaskBoardFilters
        filters={filters}
        activeCwd={activeCwd}
        cwdItems={cwdItems}
        searchRef={searchRef}
        statusCounts={{
          pending: tasksByStatus['pending']?.length ?? 0,
          in_progress: tasksByStatus['in_progress']?.length ?? 0,
          blocked: tasksByStatus['blocked']?.length ?? 0,
          done: tasksByStatus['done']?.length ?? 0,
        }}
      />

      {/* Offline */}
      {isOffline && (
        <div
          style={{
            padding: '10px 14px',
            background: 'var(--err-soft)',
            border: '1px solid var(--err)',
            borderRadius: 'var(--r-2)',
            fontSize: '12px',
            color: 'var(--err)',
          }}
        >
          CCM server unreachable.
        </div>
      )}

      {/* Empty cwd / no sessions */}
      {!isLoading && !isOffline && cwds.length === 0 && (
        <div
          data-testid="task-board-empty-cwd"
          style={{
            padding: '32px 22px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div style={{ fontSize: '14px', color: 'var(--ink-2)', fontWeight: 500 }}>
            No active sessions found
          </div>
          <div style={{ fontSize: '12.5px', color: 'var(--ink-3)' }}>
            No tasks for this project yet — open a Claude Code session in this folder to populate
            the board.
          </div>
        </div>
      )}

      {/* No tasks for cwd */}
      {!isLoading && !isOffline && cwds.length > 0 && data?.total === 0 && (
        <div
          data-testid="task-board-empty"
          style={{
            padding: '32px 22px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div style={{ fontSize: '14px', color: 'var(--ink-2)', fontWeight: 500 }}>
            No tasks for this project yet
          </div>
          <div style={{ fontSize: '12.5px', color: 'var(--ink-3)' }}>
            No tasks for this project yet — open a Claude Code session in this folder.
          </div>
        </div>
      )}

      {/* 4-column Kanban */}
      <div
        data-testid="kanban-board"
        style={{ display: 'flex', gap: '12px', flex: 1, minHeight: 0 }}
      >
        {COLUMNS.map(({ status, label, testId }) => (
          <KanbanColumn
            key={status}
            status={status}
            label={label}
            testId={testId}
            tasks={tasksByStatus[status] ?? []}
            onCardClick={setSelectedTask}
            loading={isLoading}
            focusedTaskId={focusedTaskId}
          />
        ))}
      </div>

      {/* Detail modal */}
      {selectedTask != null && (
        <TaskDetailModal task={selectedTask} onClose={() => setSelectedTask(null)} />
      )}
    </div>
  )
}
