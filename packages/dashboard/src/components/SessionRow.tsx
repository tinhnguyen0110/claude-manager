/**
 * SessionRow — reusable session table row primitive (Sprint 52A — T52A-2).
 *
 * Replaces inline <tr> rendering in Sessions.tsx and RecentSessionsList.tsx.
 *
 * Props:
 *   session: Session      — session data (includes errorCount from Sprint 52A)
 *   columns: SessionColumn[] — ordered list of columns to render
 *   onClick?: () => void  — click handler
 *   focused?: boolean     — keyboard nav focus state (renders focus ring)
 *
 * data-testid: session-row-{session.id}
 *
 * Columns: 'id' | 'project' | 'status' | 'branch' | 'started' | 'duration' |
 *          'tokens' | 'cost' | 'errors' | 'tasks' | 'agent' | 'ended' | 'chev'
 */
import type { Session } from '../api/client'
import { formatProjectName, formatCurrency, formatSessionActivity } from '../lib/format'
import { formatDuration, formatTime, agentRoleStyle } from '../lib/session-format'
import { StatusIndicator } from './StatusIndicator'
import { Icon } from '../Shell'

export type SessionColumn =
  | 'id'
  | 'project'
  | 'status'
  | 'branch'
  | 'started'
  | 'duration'
  | 'tokens'
  | 'cost'
  | 'errors'
  | 'tasks'
  | 'agent'
  | 'ended'
  | 'chev'

export interface SessionRowProps {
  session: Session & { errorCount?: number }
  columns: SessionColumn[]
  onClick?: () => void
  focused?: boolean
}

// ─── Tasks progress bar ───────────────────────────────────────────────────────

function TasksProgressBar({
  done,
  total,
  sessionId,
}: {
  done: number
  total: number
  sessionId: string
}) {
  const pct = total > 0 ? (done / total) * 100 : 0
  return (
    <div
      data-testid={`session-tasks-progress-${sessionId}`}
      style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: '60px' }}
    >
      <div
        style={{
          height: '4px',
          background: 'var(--bg-3)',
          borderRadius: '999px',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            background: 'var(--ok)',
            borderRadius: '999px',
            transition: 'width 0.2s',
          }}
        />
      </div>
      <span
        style={{
          fontSize: '10.5px',
          fontFamily: 'var(--font-mono)',
          color: 'var(--ink-3)',
        }}
      >
        {done}/{total}
      </span>
    </div>
  )
}

// ─── Cell renderers ───────────────────────────────────────────────────────────

const cellStyle: React.CSSProperties = {
  padding: '9px 14px',
  borderBottom: '1px solid var(--border-soft)',
}

const monoStyle: React.CSSProperties = {
  ...cellStyle,
  fontFamily: 'var(--font-mono)',
}

function renderCell(
  col: SessionColumn,
  session: Session & { errorCount?: number },
): React.ReactNode {
  switch (col) {
    case 'id':
      return (
        <td key="id" style={{ ...monoStyle, fontSize: '11.5px', color: 'var(--ink-2)' }}>
          {session.id.slice(0, 12)}
        </td>
      )
    case 'project':
      return (
        <td key="project" style={{ ...cellStyle, fontWeight: 500 }}>
          {formatProjectName(session.projectPath)}
        </td>
      )
    case 'branch':
      return (
        <td
          key="branch"
          style={{
            ...monoStyle,
            fontSize: '11px',
            color: session.gitBranch ? 'var(--ink-2)' : 'var(--ink-4)',
          }}
        >
          {session.gitBranch ?? '—'}
        </td>
      )
    case 'status': {
      // T90D-FE-3: show precise activity label using lastEventAt
      const lea = (session as { lastEventAt?: number | null }).lastEventAt
      const activityLabel = formatSessionActivity(
        session.status,
        lea,
        session.endedAt,
        session.tokenInputTotal,
        session.tokenOutputTotal,
      )
      return (
        <td key="status" style={cellStyle}>
          <StatusIndicator
            status={session.status === 'active' ? 'online' : 'offline'}
            label={activityLabel}
            compact
          />
        </td>
      )
    }
    case 'agent': {
      const role = agentRoleStyle(session.agentRole)
      return (
        <td key="agent" style={cellStyle}>
          {role ? (
            <span
              data-testid={`role-${session.id}`}
              style={{
                padding: '1px 6px',
                borderRadius: '999px',
                fontSize: '10.5px',
                fontFamily: 'var(--font-mono)',
                background: 'var(--bg-3)',
                border: '1px solid var(--border-strong)',
                color: role.color,
              }}
            >
              {role.label}
            </span>
          ) : (
            <span style={{ color: 'var(--ink-4)', fontSize: '11px' }}>—</span>
          )}
        </td>
      )
    }
    case 'duration':
      return (
        <td key="duration" style={monoStyle}>
          {formatDuration(session.startedAt, session.endedAt)}
        </td>
      )
    case 'tokens':
      return (
        <td key="tokens" style={monoStyle}>
          {((session.tokenInputTotal + session.tokenOutputTotal) / 1000).toFixed(1)}k
        </td>
      )
    case 'cost':
      return (
        <td
          key="cost"
          style={{
            ...monoStyle,
            color: (session.costEstimate ?? 0) > 0 ? 'var(--ink-1)' : 'var(--ink-4)',
          }}
        >
          {(session.costEstimate ?? 0) > 0 ? formatCurrency(session.costEstimate) : '—'}
        </td>
      )
    case 'errors': {
      const errorCount = session.errorCount ?? 0
      return (
        <td
          key="errors"
          data-testid={`session-errors-cell-${session.id}`}
          style={{
            ...monoStyle,
            color: errorCount > 0 ? 'var(--err)' : 'var(--ink-4)',
            fontWeight: errorCount > 0 ? 600 : 400,
          }}
        >
          {errorCount > 0 ? errorCount : '—'}
        </td>
      )
    }
    case 'tasks': {
      const done = session.taskDoneCount ?? 0
      const total = session.taskCount ?? 0
      if (total === 0) {
        return (
          <td key="tasks" style={{ ...monoStyle, color: 'var(--ink-4)' }}>
            —
          </td>
        )
      }
      return (
        <td key="tasks" style={cellStyle}>
          <TasksProgressBar done={done} total={total} sessionId={session.id} />
        </td>
      )
    }
    case 'started':
      return (
        <td key="started" style={{ ...cellStyle, color: 'var(--ink-3)' }}>
          {new Date(session.startedAt).toLocaleString(undefined, {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </td>
      )
    case 'ended':
      return (
        <td key="ended" style={{ ...cellStyle, color: 'var(--ink-3)' }}>
          {session.endedAt != null ? formatTime(session.endedAt) : '—'}
        </td>
      )
    case 'chev':
      return (
        <td key="chev" style={cellStyle}>
          <Icon name="chev" size={12} />
        </td>
      )
    default:
      return null
  }
}

// ─── SessionRow ───────────────────────────────────────────────────────────────

export function SessionRow({ session, columns, onClick, focused = false }: SessionRowProps) {
  return (
    <tr
      data-testid={`session-row-${session.id}`}
      {...(focused ? { 'data-focused': 'true' } : {})}
      onClick={onClick}
      style={{
        cursor: onClick != null ? 'pointer' : 'default',
        outline: focused ? '2px solid var(--accent)' : 'none',
        outlineOffset: '-2px',
      }}
      onMouseEnter={(e) => {
        if (!focused) {
          ;(e.currentTarget as HTMLTableRowElement).style.background = 'var(--bg-3)'
        }
      }}
      onMouseLeave={(e) => {
        if (!focused) {
          ;(e.currentTarget as HTMLTableRowElement).style.background = ''
        }
      }}
    >
      {columns.map((col) => renderCell(col, session))}
    </tr>
  )
}
