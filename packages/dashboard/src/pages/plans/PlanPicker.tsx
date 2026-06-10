/**
 * PlanPicker — sessions list filtered to sessions-with-plans (Sprint 55 T55-2 extraction).
 * Sprint 71 T71-1: Replaced N+1 query pattern with single /api/sessions/with-plans call.
 *   - Old: fetch 30 sessions → per-session /plans query → client-side filter (broken: only hits newest 30)
 *   - New: fetch /api/sessions/with-plans directly → planCount on each session → no N+1
 * T71-2: Shows planCount badge + project name + session ID
 * T71-3: Header subtitle "N sessions with M plans total"
 * T71-4: Search input (client-side filter by project name)
 * T71-5: Date range filter (sinceMs/untilMs URL sync)
 */
import { useDeferredValue, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { client, CcmOfflineError } from '../../api/client'
import { formatProjectName } from '../../lib/format'
import { SourceBadge } from './SourceBadge'
import { encodeProjectPath } from '../conversations/conversation-format'

// Session shape returned by /api/sessions/with-plans
interface SessionWithPlanCount {
  id: string
  projectPath?: string | null
  status: string
  startedAt: number
  endedAt?: number | null
  planCount: number
}

// ─── Per-session row (no per-session plans fetch — uses planCount from parent) ──

function PlanPickerSessionRow({ session }: { session: SessionWithPlanCount }) {
  const navigate = useNavigate()
  const projectName = formatProjectName(session.projectPath ?? '')
  const planCount = session.planCount

  return (
    <div
      data-testid={`session-row-${session.id}`}
      onClick={() => void navigate(`/plans/${session.id}`)}
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr auto auto',
        gap: '12px',
        padding: '12px 16px',
        borderTop: '1px solid var(--border-soft)',
        alignItems: 'center',
        cursor: 'pointer',
      }}
      onMouseEnter={(e) => {
        ;(e.currentTarget as HTMLDivElement).style.background = 'var(--bg-3)'
      }}
      onMouseLeave={(e) => {
        ;(e.currentTarget as HTMLDivElement).style.background = ''
      }}
    >
      <div>
        <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--ink-0)' }}>
          {projectName}
        </div>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '10.5px',
            color: 'var(--ink-3)',
            marginTop: '2px',
          }}
        >
          {session.id.slice(0, 16)}
        </div>
      </div>
      {/* T71-2: planCount + T78-FE-1: Plan Mode badge */}
      <div
        style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'flex-end' }}
      >
        {/* All sessions here have ExitPlanMode plans post-Sprint 77 migration */}
        <SourceBadge source="ExitPlanMode" />
        <span
          data-testid={`plan-count-${session.id}`}
          style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--accent)' }}
        >
          {planCount} plan{planCount !== 1 ? 's' : ''}
        </span>
      </div>
      {/* T86-FE-3: View conversation icon button */}
      <button
        data-testid={`view-conversation-link-${session.id}`}
        onClick={(e) => {
          e.stopPropagation() // don't navigate to /plans/:id
          const params = new URLSearchParams({ open: session.id })
          if (session.projectPath) params.set('project', encodeProjectPath(session.projectPath))
          void navigate(`/conversations?${params.toString()}`)
        }}
        title="View conversation transcript"
        style={{
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          fontSize: '14px',
          padding: '2px 4px',
          color: 'var(--ink-3)',
          borderRadius: 'var(--r-1)',
        }}
        onMouseEnter={(e) => {
          ;(e.currentTarget as HTMLButtonElement).style.color = 'var(--ink-1)'
        }}
        onMouseLeave={(e) => {
          ;(e.currentTarget as HTMLButtonElement).style.color = 'var(--ink-3)'
        }}
      >
        💬
      </button>
    </div>
  )
}

// ─── PlanPicker ───────────────────────────────────────────────────────────────

export function PlanPicker() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [searchInput, setSearchInput] = useState(() => searchParams.get('q') ?? '')
  const debouncedQ = useDeferredValue(searchInput)

  // T71-5: date range URL sync
  const sinceMs = searchParams.get('sinceMs')
    ? parseInt(searchParams.get('sinceMs')!, 10)
    : undefined
  const untilMs = searchParams.get('untilMs')
    ? parseInt(searchParams.get('untilMs')!, 10)
    : undefined

  const { data, isLoading, error } = useQuery({
    queryKey: ['sessions', 'with-plans', sinceMs, untilMs] as const,
    queryFn: async () => {
      const res = await client.sessions.withPlans()
      return res.data
    },
  })

  const isOffline = error instanceof CcmOfflineError
  const allSessions = (data?.items ?? []).filter((s) => s.planCount > 0) as SessionWithPlanCount[]

  // T71-4: client-side search filter
  const sessions = debouncedQ
    ? allSessions.filter(
        (s) =>
          formatProjectName(s.projectPath ?? '')
            .toLowerCase()
            .includes(debouncedQ.toLowerCase()) ||
          s.id.toLowerCase().includes(debouncedQ.toLowerCase()),
      )
    : allSessions

  // T71-3: plan total
  const totalPlans = sessions.reduce((acc, s) => acc + (s.planCount ?? 0), 0)

  function updateDateFilter(key: string, value: string | undefined) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      if (value) next.set(key, value)
      else next.delete(key)
      return next
    })
  }

  return (
    <div data-testid="screen-plans" style={{ padding: '18px 22px 28px' }}>
      {/* Header */}
      <div
        style={{
          paddingBottom: '14px',
          marginBottom: '14px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '11px',
            color: 'var(--ink-3)',
            marginBottom: '4px',
          }}
        >
          workspace / <span style={{ color: 'var(--ink-2)' }}>plans</span>
        </div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>Plans</h1>
        {/* T71-3: subtitle */}
        <p
          data-testid="plans-summary"
          style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}
        >
          {isLoading
            ? 'Loading…'
            : `${sessions.length} session${sessions.length !== 1 ? 's' : ''} with ${totalPlans} plan${totalPlans !== 1 ? 's' : ''} total`}
        </p>
      </div>

      {isOffline && (
        <div
          style={{
            padding: '10px 14px',
            background: 'var(--err-soft)',
            border: '1px solid var(--err)',
            borderRadius: 'var(--r-2)',
            fontSize: '12px',
            color: 'var(--err)',
            marginBottom: '12px',
          }}
        >
          CCM server unreachable.
        </div>
      )}

      {/* T71-4: Search + T71-5: Date range */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '14px', flexWrap: 'wrap' }}>
        <input
          data-testid="plans-search-input"
          type="search"
          aria-label="Search plans by project"
          value={searchInput}
          onChange={(e) => {
            setSearchInput(e.target.value)
            setSearchParams((prev) => {
              const next = new URLSearchParams(prev)
              if (e.target.value) next.set('q', e.target.value)
              else next.delete('q')
              return next
            })
          }}
          placeholder="Search by project name…"
          style={{
            flex: 1,
            minWidth: '160px',
            padding: '6px 10px',
            fontSize: '12.5px',
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-2)',
            color: 'var(--ink-1)',
            boxSizing: 'border-box',
          }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <label htmlFor="plans-date-since" style={{ fontSize: '11px', color: 'var(--ink-3)' }}>
            Since
          </label>
          <input
            id="plans-date-since"
            data-testid="plans-date-since"
            type="date"
            value={sinceMs ? new Date(sinceMs).toISOString().slice(0, 10) : ''}
            onChange={(e) =>
              updateDateFilter(
                'sinceMs',
                e.target.value ? String(new Date(e.target.value).getTime()) : undefined,
              )
            }
            style={{
              padding: '4px 8px',
              fontSize: '12px',
              background: 'var(--bg-2)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
              color: 'var(--ink-1)',
            }}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <label htmlFor="plans-date-until" style={{ fontSize: '11px', color: 'var(--ink-3)' }}>
            Until
          </label>
          <input
            id="plans-date-until"
            data-testid="plans-date-until"
            type="date"
            value={untilMs ? new Date(untilMs).toISOString().slice(0, 10) : ''}
            onChange={(e) =>
              updateDateFilter(
                'untilMs',
                e.target.value ? String(new Date(e.target.value).getTime()) : undefined,
              )
            }
            style={{
              padding: '4px 8px',
              fontSize: '12px',
              background: 'var(--bg-2)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
              color: 'var(--ink-1)',
            }}
          />
        </div>
      </div>

      {isLoading ? (
        <div
          data-testid="plans-loading"
          style={{ padding: '24px', textAlign: 'center', color: 'var(--ink-3)', fontSize: '12px' }}
        >
          Loading sessions with plans…
        </div>
      ) : sessions.length === 0 ? (
        // T55-6: global empty state (no sessions with plans)
        <div
          data-testid="plans-empty-global"
          style={{ padding: '32px', textAlign: 'center', color: 'var(--ink-3)', fontSize: '12px' }}
        >
          {debouncedQ
            ? `No sessions match "${debouncedQ}"`
            : 'No plans yet — Claude Code creates plans during planning mode (Shift+Tab).'}
        </div>
      ) : (
        <div
          style={{
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-3)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '10px 16px',
              borderBottom: '1px solid var(--border)',
              background: 'var(--bg-2)',
            }}
          >
            <h2 style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: 'var(--ink-0)' }}>
              Sessions ({sessions.length})
            </h2>
          </div>
          {sessions.map((s) => (
            <PlanPickerSessionRow key={s.id} session={s} />
          ))}
        </div>
      )}
    </div>
  )
}
