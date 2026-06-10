/**
 * ActiveSessionsCards — real-time grid of active Claude Code sessions.
 * Sprint 52A T52A-5: refactored to use SessionCard primitive (< 250 LOC).
 *
 * Initial data: React Query (client.sessions.list with status filter)
 * Live updates: useSSE events (session.*, task.*, tool_call.*)
 *
 * Defensive cases:
 * - Zero sessions: "No active sessions" placeholder
 * - Server offline: grayed out cards + offline message
 * - SSE dropped events: React Query invalidation refetches
 * - >MAX_VISIBLE sessions: shows first MAX_VISIBLE + overflow note
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useReducer, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { client, CcmOfflineError, type Session } from '../../api/client'
import { useSSE } from '../../hooks/useSSE'
import { qk } from '../../lib/queryClient'
import { SessionCard } from '../../components/SessionCard'
import type { LiveOverlay } from '../../components/SessionCard'
import { SessionCardSkeleton } from '../../components/skeletons/SessionCardSkeleton'
import { NoActiveSessions } from '../../components/empty-states/NoActiveSessions'
import { Icon } from '../../Shell'

// ─── Local session state ──────────────────────────────────────────────────────

interface LiveSession {
  id: string
  projectPath: string
  gitBranch?: string
  status: 'active' | 'ended'
  tokenInputTotal: number
  tokenOutputTotal: number
  costEstimate: number
  startedAt: number
  endedAt?: number | null
  lastEvent: string
  lastEventAt: number
  tasksDone: number
  tasksTotal: number
  agentRole?: string | null
  taskCount?: number
  taskDoneCount?: number
  gitBranch_?: string
}

type SessionAction =
  | { type: 'seed'; sessions: Session[] }
  | { type: 'session_started'; id: string; projectPath: string; startedAt: number }
  | { type: 'session_ended'; id: string }
  | { type: 'tool_call'; id: string; toolName: string }
  | { type: 'task_created'; id: string }
  | { type: 'task_completed'; id: string }

function sessionReducer(
  state: Record<string, LiveSession>,
  action: SessionAction,
): Record<string, LiveSession> {
  switch (action.type) {
    case 'seed': {
      const next = { ...state }
      for (const s of action.sessions) {
        const existing = next[s.id]
        next[s.id] = {
          id: s.id,
          projectPath: s.projectPath ?? existing?.projectPath ?? 'unknown',
          ...(s.gitBranch ? { gitBranch: s.gitBranch } : {}),
          status: s.status === 'active' ? 'active' : 'ended',
          tokenInputTotal: s.tokenInputTotal,
          tokenOutputTotal: s.tokenOutputTotal,
          costEstimate: s.costEstimate ?? 0,
          startedAt: s.startedAt,
          ...(s.endedAt != null ? { endedAt: s.endedAt } : {}),
          lastEvent: existing?.lastEvent ?? '—',
          lastEventAt: existing?.lastEventAt ?? s.startedAt,
          tasksDone: s.taskDoneCount ?? 0,
          tasksTotal: s.taskCount ?? 0,
          ...(s.agentRole != null ? { agentRole: s.agentRole } : {}),
          ...(s.taskCount != null ? { taskCount: s.taskCount } : {}),
          ...(s.taskDoneCount != null ? { taskDoneCount: s.taskDoneCount } : {}),
        }
      }
      return next
    }
    case 'session_started':
      return {
        ...state,
        [action.id]: {
          id: action.id,
          projectPath: action.projectPath,
          status: 'active',
          tokenInputTotal: 0,
          tokenOutputTotal: 0,
          costEstimate: 0,
          startedAt: action.startedAt,
          lastEvent: 'Session started',
          lastEventAt: action.startedAt,
          tasksDone: 0,
          tasksTotal: 0,
        },
      }
    case 'session_ended': {
      const existing = state[action.id]
      if (existing == null) return state
      return { ...state, [action.id]: { ...existing, status: 'ended' } }
    }
    case 'tool_call': {
      const existing = state[action.id]
      if (existing == null) return state
      return {
        ...state,
        [action.id]: { ...existing, lastEvent: action.toolName, lastEventAt: Date.now() },
      }
    }
    case 'task_created': {
      const existing = state[action.id]
      if (existing == null) return state
      return { ...state, [action.id]: { ...existing, tasksTotal: existing.tasksTotal + 1 } }
    }
    case 'task_completed': {
      const existing = state[action.id]
      if (existing == null) return state
      return { ...state, [action.id]: { ...existing, tasksDone: existing.tasksDone + 1 } }
    }
    default:
      return state
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Convert LiveSession to Session shape for SessionCard primitive */
function liveToSession(ls: LiveSession): Session {
  return {
    id: ls.id,
    projectPath: ls.projectPath,
    ...(ls.gitBranch ? { gitBranch: ls.gitBranch } : {}),
    status: ls.status,
    tokenInputTotal: ls.tokenInputTotal,
    tokenOutputTotal: ls.tokenOutputTotal,
    costEstimate: ls.costEstimate,
    startedAt: ls.startedAt,
    ...(ls.endedAt != null ? { endedAt: ls.endedAt } : {}),
    ...(ls.agentRole != null ? { agentRole: ls.agentRole } : {}),
    taskCount: ls.tasksTotal,
    taskDoneCount: ls.tasksDone,
  } as Session
}

function liveToOverlay(ls: LiveSession): LiveOverlay {
  return {
    lastEvent: ls.lastEvent,
    lastEventAt: ls.lastEventAt,
    tasksDone: ls.tasksDone,
    tasksTotal: ls.tasksTotal,
  }
}

// ─── Main component ───────────────────────────────────────────────────────────

export interface ActiveSessionsCardsProps {
  'data-testid'?: string
}

const MAX_VISIBLE = 10

export function ActiveSessionsCards({ 'data-testid': testId }: ActiveSessionsCardsProps) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [sessions, dispatch] = useReducer(sessionReducer, {})
  const lastProcessedCount = useRef(0)

  const { data, isLoading, isError, error } = useQuery({
    queryKey: qk.sessions.list({ status: 'active' }),
    queryFn: async () => {
      const envelope = await client.sessions.list({ status: 'active' })
      return envelope.data
    },
  })

  useEffect(() => {
    if (data != null) dispatch({ type: 'seed', sessions: data.items })
  }, [data])

  const { events, dropped } = useSSE({
    filter: { type: ['session_started', 'session_ended', 'tool_call', 'task_changed'] },
    maxEvents: 500,
  })

  useEffect(() => {
    const newEvents = events.slice(lastProcessedCount.current)
    lastProcessedCount.current = events.length
    for (const evt of newEvents) {
      const top = (evt.data ?? {}) as Record<string, unknown>
      const p =
        top['payload'] != null && typeof top['payload'] === 'object'
          ? (top['payload'] as Record<string, unknown>)
          : top
      const sessionId = String(top['sessionId'] ?? p['sessionId'] ?? p['id'] ?? '')
      if (!sessionId) continue
      if (evt.type === 'session_started') {
        const sess = (p['session'] ?? p) as Record<string, unknown>
        dispatch({
          type: 'session_started',
          id: String(sess['id'] ?? sessionId),
          projectPath: String(sess['projectPath'] ?? 'unknown'),
          startedAt: Number(sess['startedAt'] ?? Date.now()),
        })
      } else if (evt.type === 'session_ended') {
        dispatch({ type: 'session_ended', id: sessionId })
      } else if (evt.type === 'tool_call') {
        dispatch({ type: 'tool_call', id: sessionId, toolName: String(p['toolName'] ?? 'tool') })
      } else if (evt.type === 'task_changed') {
        const task = p['task'] as Record<string, unknown> | undefined
        const status = String(task?.['status'] ?? p['status'] ?? '')
        if (status === 'done' || status === 'completed') {
          dispatch({ type: 'task_completed', id: sessionId })
        } else {
          dispatch({ type: 'task_created', id: sessionId })
        }
      }
    }
  }, [events])

  useEffect(() => {
    if (dropped > 0) void qc.invalidateQueries({ queryKey: qk.sessions.list() })
  }, [dropped, qc])

  const sessionList = Object.values(sessions)
  const activeSessions = sessionList.filter((s) => s.status === 'active')
  const showingSessions = activeSessions.slice(0, MAX_VISIBLE)
  const overflow = activeSessions.length - MAX_VISIBLE
  const isOffline = error instanceof CcmOfflineError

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
          <Icon name="activity" size={12} />
          Live sessions
          {activeSessions.length > 0 && (
            <span
              style={{
                padding: '1px 6px',
                background: 'var(--ok-soft)',
                border: '1px solid #2a4a2c',
                borderRadius: '999px',
                fontSize: '10.5px',
                color: 'var(--ok)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {activeSessions.length}
            </span>
          )}
        </h3>
        <span style={{ fontSize: '10.5px', color: 'var(--ink-3)', fontFamily: 'var(--font-mono)' }}>
          streaming over SSE · :3456/events
        </span>
      </div>

      {/* Body */}
      {isLoading ? (
        <SessionCardSkeleton
          count={2}
          data-testid={testId != null ? `${testId}-loading` : 'sessions-loading'}
        />
      ) : isOffline || isError ? (
        <div
          data-testid={testId != null ? `${testId}-offline` : 'sessions-offline'}
          style={{
            padding: '24px',
            textAlign: 'center',
            color: 'var(--err)',
            fontSize: '12px',
            fontFamily: 'var(--font-mono)',
          }}
        >
          Cannot load sessions — CCM is offline.
        </div>
      ) : showingSessions.length === 0 ? (
        <NoActiveSessions data-testid={testId != null ? `${testId}-empty` : 'sessions-empty'} />
      ) : (
        <>
          {showingSessions.map((ls, i) => (
            <div key={ls.id} style={{ borderTop: i > 0 ? '1px solid var(--border-soft)' : 'none' }}>
              <SessionCard
                session={liveToSession(ls)}
                variant="comfortable"
                liveOverlay={liveToOverlay(ls)}
              />
            </div>
          ))}
          {overflow > 0 && (
            <button
              onClick={() => navigate('/sessions')}
              data-testid="sessions-overflow-link"
              style={{
                width: '100%',
                padding: '10px 14px',
                fontSize: '11.5px',
                color: 'var(--ink-2)',
                background: 'var(--bg-3)',
                border: 'none',
                borderTop: '1px solid var(--border-soft)',
                fontFamily: 'var(--font-mono)',
                cursor: 'pointer',
                textAlign: 'center',
                transition: 'background 0.15s, color 0.15s',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'var(--bg-4)'
                e.currentTarget.style.color = 'var(--accent)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'var(--bg-3)'
                e.currentTarget.style.color = 'var(--ink-2)'
              }}
            >
              + {overflow} more session{overflow !== 1 ? 's' : ''} — view all in Sessions →
            </button>
          )}
        </>
      )}
    </div>
  )
}
