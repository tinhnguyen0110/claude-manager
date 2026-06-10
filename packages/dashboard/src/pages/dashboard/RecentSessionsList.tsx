/**
 * RecentSessionsList — table of last 10 sessions.
 * Sprint 52A T52A-6: refactored to use SessionRow primitive (< 250 LOC).
 * Sprint 51: Deviation column dropped (replaced by Errors Today in GlobalStats).
 *
 * Sprint 8 / T_42 F3: subscribes to SSE `session_ended` events and invalidates
 * the React Query cache, so the list stays current without manual refresh.
 */
import { useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { client, CcmOfflineError, type Session } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { useSSE } from '../../hooks/useSSE'
import { SessionRow } from '../../components/SessionRow'
import type { SessionColumn } from '../../components/SessionRow'
import { Icon } from '../../Shell'
import { formatProjectName, formatCurrency } from '../../lib/format'
import { formatDuration, formatTime } from '../../lib/session-format'

const COLUMNS: SessionColumn[] = [
  'id',
  'project',
  'status', // T81-FE-4: shows 📡 live pill for active sessions
  'duration',
  'tokens',
  'cost',
  'tasks',
  'ended',
  'chev',
]

const HEADERS: Record<SessionColumn, string> = {
  id: 'Session',
  project: 'Project',
  status: 'Status',
  branch: 'Branch',
  started: 'Started',
  duration: 'Duration',
  tokens: 'Tokens',
  cost: 'Cost',
  errors: 'Errors',
  tasks: 'Tasks',
  agent: 'Role',
  ended: 'Ended',
  chev: '',
}

export interface RecentSessionsListProps {
  'data-testid'?: string
}

export function RecentSessionsList({ 'data-testid': testId }: RecentSessionsListProps) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const queryKey = qk.sessions.list({ limit: 10 })

  const { data, isLoading, isError, error } = useQuery({
    queryKey,
    queryFn: async () => {
      const envelope = await client.sessions.list({ limit: 10 })
      return envelope.data
    },
  })

  // Sprint 8 / T_42 F3: invalidate on session_ended; T90B-FE-1: also on session_started
  // (session_started fires on reactivation — need to refresh so resumed sessions surface)
  const { events } = useSSE({
    filter: { type: ['session_ended', 'session_started'] },
    maxEvents: 50,
  })
  const lastSeenRef = useRef(0)
  useEffect(() => {
    const newEvents = events.slice(lastSeenRef.current)
    if (newEvents.length === 0) return
    lastSeenRef.current = events.length
    if (newEvents.some((e) => e.type === 'session_ended' || e.type === 'session_started')) {
      void qc.invalidateQueries({ queryKey })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, qc])

  const isOffline = error instanceof CcmOfflineError

  // T90B-FE-1: active sessions first; T90D-FE-2: use lastEventAt for recency sort.
  const rawSessions = data?.items ?? []
  const sessions = [...rawSessions].sort((a, b) => {
    const aActive = a.status === 'active' ? 1 : 0
    const bActive = b.status === 'active' ? 1 : 0
    if (aActive !== bActive) return bActive - aActive // active first
    // Both same status — sort by lastEventAt > endedAt > startedAt DESC
    const lea = (a as { lastEventAt?: number | null }).lastEventAt
    const leb = (b as { lastEventAt?: number | null }).lastEventAt
    const aTime = lea ?? a.endedAt ?? a.startedAt
    const bTime = leb ?? b.endedAt ?? b.startedAt
    return bTime - aTime
  })

  return (
    <div
      data-testid={testId}
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        overflow: 'hidden',
        marginTop: '14px',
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
          <Icon name="clock" size={12} />
          Recent conversations
        </h3>
        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            style={{
              padding: '3px 8px',
              fontSize: '11px',
              background: 'transparent',
              color: 'var(--ink-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <Icon name="filter" size={11} /> Filter
          </button>
          <button
            data-testid={testId != null ? `${testId}-export` : 'recent-export'}
            onClick={() => {
              const rows = sessions.map((s: Session) =>
                [
                  s.id,
                  formatProjectName(s.projectPath),
                  formatDuration(s.startedAt, s.endedAt),
                  ((s.tokenInputTotal + s.tokenOutputTotal) / 1000).toFixed(1) + 'k',
                  formatCurrency(s.costEstimate ?? 0),
                  s.taskDoneCount != null && s.taskCount != null
                    ? `${s.taskDoneCount}/${s.taskCount}`
                    : '—',
                  s.endedAt != null ? formatTime(s.endedAt) : '—',
                ].join(','),
              )
              const csv = ['session,project,duration,tokens,cost,tasks,ended', ...rows].join('\n')
              const a = document.createElement('a')
              a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
              a.download = `ccm-sessions-${new Date().toISOString().slice(0, 10)}.csv`
              a.click()
            }}
            style={{
              padding: '3px 8px',
              fontSize: '11px',
              background: 'transparent',
              color: 'var(--ink-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <Icon name="download" size={11} /> Export
          </button>
        </div>
      </div>

      {/* Table */}
      {isLoading ? (
        <div
          style={{ padding: '24px', textAlign: 'center', color: 'var(--ink-3)', fontSize: '12px' }}
        >
          Loading…
        </div>
      ) : isOffline || isError ? (
        <div
          data-testid={testId != null ? `${testId}-error` : 'recent-error'}
          style={{
            padding: '24px',
            textAlign: 'center',
            color: 'var(--err)',
            fontSize: '12px',
            fontFamily: 'var(--font-mono)',
          }}
        >
          Cannot load recent sessions.
        </div>
      ) : sessions.length === 0 ? (
        <div
          data-testid={testId != null ? `${testId}-empty` : 'recent-empty'}
          style={{ padding: '24px', textAlign: 'center', color: 'var(--ink-3)', fontSize: '12px' }}
        >
          No recent CLI conversations yet.
        </div>
      ) : (
        <table
          data-testid={testId != null ? `${testId}-table` : 'recent-table'}
          style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}
        >
          <thead>
            <tr>
              {COLUMNS.map((col) => (
                <th
                  key={col}
                  style={{
                    textAlign: 'left',
                    fontSize: '10.5px',
                    textTransform: 'uppercase',
                    letterSpacing: '.07em',
                    color: 'var(--ink-3)',
                    fontWeight: 500,
                    padding: '8px 14px',
                    borderBottom: '1px solid var(--border)',
                    background: 'var(--bg-2)',
                  }}
                >
                  {HEADERS[col]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sessions.map((s: Session) => (
              <SessionRow
                key={s.id}
                session={s}
                columns={COLUMNS}
                onClick={() => navigate(`/sessions/${s.id}`)}
              />
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
