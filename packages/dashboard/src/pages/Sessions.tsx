/**
 * Sessions — list of all sessions linking to SessionLive.
 * Route: /sessions
 *
 * Sprint 52A refactor + features:
 * - T52A-4:  Uses SessionRow primitive + useSessionsFilter hook (URL-synced)
 * - T52A-10: Server-side search (debounced 300ms)
 * - T52A-11: Errors-only filter chip (?errors=true, also reads ?errorsOnly=true)
 * - T52A-12: Errors column (red when > 0)
 * - T52A-13: Sortable column headers (asc → desc → off cycle)
 * - T52A-14: Date range picker (native inputs, URL-synced)
 * - T52A-15: Tasks progress bar inline (in SessionRow via 'tasks' column)
 * - T52A-16: Loading skeleton rows + empty states (filtered vs global)
 * - T52A-17: Keyboard nav j/k/Enter, / focuses search
 */
import { useRef, useEffect, useCallback, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { client, type Session } from '../api/client'
import { qk } from '../lib/queryClient'
import { SessionRow } from '../components/SessionRow'
import type { SessionColumn } from '../components/SessionRow'
import { useSessionsFilter, CLI_ENTRYPOINTS, SDK_ENTRYPOINTS } from './sessions/useSessionsFilter'
import type { SortableColumn } from './sessions/useSessionsFilter'

const PAGE_SIZE = 50

// ─── Column config ─────────────────────────────────────────────────────────────

const COLUMNS: SessionColumn[] = [
  'id',
  'project',
  'branch',
  'agent',
  'status',
  'duration',
  'tokens',
  'cost',
  'tasks',
  'errors',
  'started',
  'chev',
]

interface ColumnDef {
  label: string
  sortKey?: SortableColumn
}

const COLUMN_DEFS: Record<SessionColumn, ColumnDef> = {
  id: { label: 'Session' },
  project: { label: 'Project' },
  branch: { label: 'Branch' },
  agent: { label: 'Role' },
  status: { label: 'Status' },
  duration: { label: 'Duration', sortKey: 'duration' },
  tokens: { label: 'Tokens' },
  cost: { label: 'Cost', sortKey: 'costEstimate' },
  tasks: { label: 'Tasks' },
  errors: { label: 'Errors', sortKey: 'errorCount' },
  started: { label: 'Started', sortKey: 'startedAt' },
  ended: { label: 'Ended' },
  chev: { label: '' },
}

// ─── Filter chip ───────────────────────────────────────────────────────────────

function FilterChip({
  label,
  active,
  testId,
  onClick,
}: {
  label: string
  active: boolean
  testId: string
  onClick: () => void
}) {
  return (
    <button
      data-testid={testId}
      aria-pressed={active}
      onClick={onClick}
      style={{
        padding: '4px 12px',
        fontSize: '11.5px',
        background: active ? 'var(--accent-soft)' : 'var(--bg-2)',
        color: active ? 'var(--accent)' : 'var(--ink-2)',
        border: `1px solid ${active ? 'var(--accent-line)' : 'var(--border)'}`,
        borderRadius: 'var(--r-2)',
        cursor: 'pointer',
        fontFamily: 'var(--font-sans)',
        fontWeight: active ? 500 : 400,
      }}
    >
      {label}
    </button>
  )
}

// ─── Skeleton rows ─────────────────────────────────────────────────────────────

function SkeletonRows({ count = 5 }: { count?: number }) {
  return (
    <tbody data-testid="sessions-skeleton" aria-busy="true">
      {Array.from({ length: count }).map((_, i) => (
        <tr key={i}>
          {COLUMNS.map((col) => (
            <td
              key={col}
              style={{ padding: '9px 14px', borderBottom: '1px solid var(--border-soft)' }}
            >
              <span
                className="skeleton"
                style={{
                  display: 'block',
                  height: 12,
                  width: col === 'id' ? 80 : col === 'project' ? 120 : col === 'chev' ? 12 : 60,
                  borderRadius: 'var(--r-1)',
                }}
              />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export function Sessions() {
  const navigate = useNavigate()
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [focusedIndex, setFocusedIndex] = useState<number>(-1)

  const filter = useSessionsFilter()
  const {
    queryParams,
    status,
    source,
    showEmpty,
    errorsOnly,
    sinceMs,
    untilMs,
    sortBy,
    sortDir,
    page,
    hasActiveFilters,
  } = filter

  const total_pages_ref = useRef(1)
  const { data, isLoading, isError } = useQuery({
    queryKey: qk.sessions.list(queryParams),
    queryFn: async () => {
      const env = await client.sessions.list(
        queryParams as Parameters<typeof client.sessions.list>[0],
      )
      return env.data
    },
  })

  // T80-FE-2/6: Client-side source + empty filter (BE doesn't have entrypoint param yet)
  const allSessions: Array<Session & { errorCount?: number; entrypoint?: string | null }> =
    data?.items ?? []

  const sessions = allSessions.filter((s) => {
    // T80-FE-6: hide empty sessions by default (0 tokens + 0 tasks ≈ empty)
    const isEmpty = (s.tokenInputTotal ?? 0) === 0 && (s.tokenOutputTotal ?? 0) === 0
    if (isEmpty && !showEmpty) return false
    // T80-FE-2: source filter
    // null/undefined entrypoint → include only in 'All' (not CLI/SDK — unknown origin)
    const ep = s.entrypoint ?? null
    if (source === 'cli') return ep !== null && CLI_ENTRYPOINTS.has(ep)
    if (source === 'sdk') return ep !== null && SDK_ENTRYPOINTS.has(ep)
    return true // 'all'
  })

  const total = data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  total_pages_ref.current = totalPages

  // Reset focused row when sessions change
  useEffect(() => {
    setFocusedIndex(-1)
  }, [sessions.length, queryParams.offset])

  // T80-FE-3: Smart subtitle reflecting source filter
  // T90A-FE-1: source filter is client-side → data?.total is unfiltered DB total.
  //   When source != 'all', show page count only (can't know filtered total without extra API call).
  //   When source == 'all', total is accurate.
  const activeCount = sessions.filter((s) => s.status === 'active').length
  const sourceLabel = source === 'cli' ? 'CLI' : source === 'sdk' ? 'SDK' : ''
  const filteredTotal = source === 'all' ? total : null // unknown for filtered sources
  const subtitle =
    data != null
      ? filteredTotal != null
        ? `${sessions.length} of ${filteredTotal} ${sourceLabel ? sourceLabel + ' ' : ''}conversation${filteredTotal !== 1 ? 's' : ''} · ${activeCount} active · page ${page + 1} of ${totalPages}`
        : `${sessions.length} ${sourceLabel ? sourceLabel + ' ' : ''}conversation${sessions.length !== 1 ? 's' : ''} this page · ${activeCount} active · page ${page + 1} of ${totalPages}`
      : 'Loading…'

  // T80-FE-6: count of hidden empty sessions for toggle label
  const emptyCount = allSessions.filter(
    (s) => (s.tokenInputTotal ?? 0) === 0 && (s.tokenOutputTotal ?? 0) === 0,
  ).length

  // ── Keyboard navigation (j/k/Enter, / for search) ──────────────────────────

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      const inInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA'

      if (e.key === '/' && !inInput) {
        e.preventDefault()
        searchInputRef.current?.focus()
        return
      }

      if (inInput) return

      if (e.key === 'j') {
        e.preventDefault()
        setFocusedIndex((i) => Math.min(i + 1, sessions.length - 1))
      } else if (e.key === 'k') {
        e.preventDefault()
        setFocusedIndex((i) => Math.max(i - 1, 0))
      } else if (e.key === 'Enter') {
        if (focusedIndex >= 0 && focusedIndex < sessions.length) {
          const s = sessions[focusedIndex]
          if (s) navigate(`/sessions/${s.id}`)
        }
      }
    },
    [sessions, focusedIndex, navigate],
  )

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])

  // ── Date input helpers ─────────────────────────────────────────────────────

  function epochToDateInput(ms: number | null): string {
    if (ms == null) return ''
    return new Date(ms).toISOString().slice(0, 10)
  }

  function dateInputToEpoch(val: string): number | null {
    if (!val) return null
    const d = new Date(val + 'T00:00:00')
    return isNaN(d.getTime()) ? null : d.getTime()
  }

  // Validate: untilMs must be > sinceMs
  const dateRangeError =
    sinceMs != null && untilMs != null && untilMs <= sinceMs
      ? 'End date must be after start date'
      : null

  // ── Empty states ───────────────────────────────────────────────────────────

  const isGlobalEmpty = !isLoading && !isError && total === 0 && !hasActiveFilters
  const isFilteredEmpty = !isLoading && !isError && sessions.length === 0 && hasActiveFilters

  // ── Sort header renderer ───────────────────────────────────────────────────

  function SortableHeader({ col }: { col: SessionColumn }) {
    const def = COLUMN_DEFS[col]
    if (!def.sortKey) {
      return <th style={thStyle}>{def.label}</th>
    }
    const isActive = sortBy === def.sortKey
    const chevron = isActive ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''
    return (
      <th style={{ ...thStyle, padding: 0 }}>
        <button
          data-testid={`sessions-sort-${def.sortKey}`}
          aria-sort={isActive ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
          onClick={() => filter.cycleSort(def.sortKey!)}
          style={{
            width: '100%',
            padding: '8px 14px',
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            textAlign: 'left',
            fontSize: '10.5px',
            textTransform: 'uppercase',
            letterSpacing: '.07em',
            color: isActive ? 'var(--ink-1)' : 'var(--ink-3)',
            fontWeight: isActive ? 600 : 500,
            fontFamily: 'inherit',
          }}
        >
          {def.label}
          {chevron}
        </button>
      </th>
    )
  }

  return (
    <div data-testid="screen-sessions" style={{ padding: '18px 22px 28px' }} tabIndex={-1}>
      {/* Page header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          paddingBottom: '14px',
          marginBottom: '16px',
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
            workspace / <span style={{ color: 'var(--ink-2)' }}>conversations</span>
          </div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0, letterSpacing: '-.01em' }}>
            Conversations
          </h1>
          <p style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}>{subtitle}</p>
        </div>
      </div>

      {/* Filter bar */}
      <div
        data-testid="sessions-filters"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          marginBottom: '8px',
          flexWrap: 'wrap',
        }}
      >
        {/* T80-FE-2: Source chips — [All][CLI][SDK], default CLI */}
        <div style={{ display: 'flex', gap: '4px' }}>
          {(['all', 'cli', 'sdk'] as const).map((s) => (
            <FilterChip
              key={s}
              label={s === 'all' ? 'All' : s.toUpperCase()}
              active={source === s}
              testId={`conv-source-chip-${s}`}
              onClick={() => filter.setSource(s)}
            />
          ))}
        </div>

        {/* Status chips */}
        <div style={{ display: 'flex', gap: '4px' }}>
          {(['all', 'active', 'ended'] as const).map((s) => (
            <FilterChip
              key={s}
              label={s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
              active={status === s}
              testId={`filter-${s}`}
              onClick={() => filter.setStatus(s)}
            />
          ))}
          <FilterChip
            label="Errors only"
            active={errorsOnly}
            testId="sessions-filter-errors"
            onClick={filter.toggleErrorsOnly}
          />
          {/* T80-FE-6: Show empty toggle */}
          <FilterChip
            label={`Show empty${emptyCount > 0 ? ` (${emptyCount})` : ''}`}
            active={showEmpty}
            testId="sessions-show-empty"
            onClick={filter.toggleShowEmpty}
          />
        </div>

        {/* Server-side search (debounced 300ms) */}
        <input
          ref={searchInputRef}
          data-testid="sessions-search"
          type="search"
          aria-label="Search sessions"
          placeholder="Search by id / project / branch…"
          value={filter.searchInputValue}
          onChange={(e) => filter.setSearchInputValue(e.target.value)}
          style={{
            flex: 1,
            maxWidth: '360px',
            padding: '5px 10px',
            fontSize: '12px',
            background: 'var(--bg-2)',
            color: 'var(--ink-1)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-2)',
            fontFamily: 'var(--font-mono)',
          }}
        />

        {/* Date range */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <input
            data-testid="sessions-date-since"
            type="date"
            value={epochToDateInput(sinceMs)}
            onChange={(e) => filter.setDateRange(dateInputToEpoch(e.target.value), untilMs)}
            style={{
              padding: '4px 8px',
              fontSize: '11.5px',
              background: 'var(--bg-2)',
              color: 'var(--ink-1)',
              border: `1px solid ${dateRangeError ? 'var(--err)' : 'var(--border)'}`,
              borderRadius: 'var(--r-2)',
              fontFamily: 'var(--font-mono)',
            }}
          />
          <span style={{ color: 'var(--ink-3)', fontSize: '11px' }}>–</span>
          <input
            data-testid="sessions-date-until"
            type="date"
            value={epochToDateInput(untilMs)}
            onChange={(e) => filter.setDateRange(sinceMs, dateInputToEpoch(e.target.value))}
            style={{
              padding: '4px 8px',
              fontSize: '11.5px',
              background: 'var(--bg-2)',
              color: 'var(--ink-1)',
              border: `1px solid ${dateRangeError ? 'var(--err)' : 'var(--border)'}`,
              borderRadius: 'var(--r-2)',
              fontFamily: 'var(--font-mono)',
            }}
          />
          {(sinceMs != null || untilMs != null) && (
            <button
              onClick={filter.clearDateRange}
              style={{
                padding: '4px 8px',
                fontSize: '11px',
                background: 'transparent',
                color: 'var(--ink-3)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--r-2)',
                cursor: 'pointer',
              }}
            >
              Clear
            </button>
          )}
        </div>

        {/* Pagination (right-aligned) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginLeft: 'auto' }}>
          <button
            data-testid="page-prev"
            onClick={() => filter.setPage(page - 1)}
            disabled={page === 0}
            style={{
              padding: '4px 10px',
              fontSize: '11.5px',
              background: page === 0 ? 'var(--bg-2)' : 'var(--bg-3)',
              color: page === 0 ? 'var(--ink-4)' : 'var(--ink-1)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
              cursor: page === 0 ? 'not-allowed' : 'pointer',
            }}
          >
            ← Prev
          </button>
          <span
            style={{
              fontSize: '11.5px',
              fontFamily: 'var(--font-mono)',
              color: 'var(--ink-3)',
              minWidth: '70px',
              textAlign: 'center',
            }}
          >
            {page + 1} / {totalPages}
          </span>
          <button
            data-testid="page-next"
            onClick={() => filter.setPage(page + 1)}
            disabled={page >= totalPages - 1}
            style={{
              padding: '4px 10px',
              fontSize: '11.5px',
              background: page >= totalPages - 1 ? 'var(--bg-2)' : 'var(--bg-3)',
              color: page >= totalPages - 1 ? 'var(--ink-4)' : 'var(--ink-1)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
              cursor: page >= totalPages - 1 ? 'not-allowed' : 'pointer',
            }}
          >
            Next →
          </button>
        </div>
      </div>

      {/* Date validation error */}
      {dateRangeError && (
        <div
          style={{
            fontSize: '11.5px',
            color: 'var(--err)',
            marginBottom: '8px',
            fontFamily: 'var(--font-mono)',
          }}
        >
          {dateRangeError}
        </div>
      )}

      {/* Table area */}
      {isError ? (
        <div
          style={{
            padding: '24px',
            textAlign: 'center',
            color: 'var(--err)',
            fontSize: '12px',
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-3)',
          }}
        >
          Failed to load sessions. Check server connection.
        </div>
      ) : isGlobalEmpty ? (
        // Welcome empty state (no sessions ever)
        <div
          data-testid="sessions-empty-global"
          style={{
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-3)',
            padding: '40px 24px',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '28px', marginBottom: '12px' }}>👋</div>
          <h2 style={{ fontSize: '16px', fontWeight: 600, margin: '0 0 8px' }}>Welcome to CCM</h2>
          <p
            style={{ fontSize: '13px', color: 'var(--ink-2)', margin: '0 0 16px', lineHeight: 1.5 }}
          >
            No sessions recorded yet. Run{' '}
            <code
              style={{
                fontFamily: 'var(--font-mono)',
                background: 'var(--bg-3)',
                padding: '1px 6px',
                borderRadius: 'var(--r-1)',
                fontSize: '12px',
              }}
            >
              claude
            </code>{' '}
            in any project directory to start tracking sessions.
          </p>
        </div>
      ) : isFilteredEmpty ? (
        // Filtered empty state
        <div
          data-testid="sessions-empty-filtered"
          style={{
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-3)',
            padding: '32px 24px',
            textAlign: 'center',
          }}
        >
          <p style={{ fontSize: '13px', color: 'var(--ink-2)', margin: '0 0 12px' }}>
            No sessions match your filters.
          </p>
          <button
            onClick={filter.clearAllFilters}
            style={{
              padding: '6px 16px',
              fontSize: '12px',
              background: 'var(--bg-3)',
              color: 'var(--ink-1)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
            }}
          >
            Clear filters
          </button>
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
          <table
            data-testid="sessions-table"
            style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}
          >
            <thead>
              <tr>
                {COLUMNS.map((col) => (
                  <SortableHeader key={col} col={col} />
                ))}
              </tr>
            </thead>
            {isLoading ? (
              <SkeletonRows count={5} />
            ) : (
              <tbody>
                {sessions.map((s, idx) => (
                  <SessionRow
                    key={s.id}
                    session={s}
                    columns={COLUMNS}
                    onClick={() => navigate(`/sessions/${s.id}`)}
                    focused={focusedIndex === idx}
                  />
                ))}
              </tbody>
            )}
          </table>
        </div>
      )}
    </div>
  )
}

// ─── Shared styles ─────────────────────────────────────────────────────────────

const thStyle: React.CSSProperties = {
  textAlign: 'left',
  fontSize: '10.5px',
  textTransform: 'uppercase',
  letterSpacing: '.07em',
  color: 'var(--ink-3)',
  fontWeight: 500,
  padding: '8px 14px',
  borderBottom: '1px solid var(--border)',
  background: 'var(--bg-2)',
}
