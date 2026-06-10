/**
 * TaskBoardFilters — filter bar + active chips (Sprint 54 T54-2).
 *
 * Sprint 54 additions:
 *   T54-7: "Clear filters" button when any filter active — data-testid="clear-filters"
 *   T54-8: Active filter chips — data-testid="filter-chip-{name}"
 *   T54-11: cwd dropdown options show "[N tasks]" suffix
 */
import type { UseTaskBoardFiltersReturn } from './useTaskBoardFilters'
import { ALL_STATUSES } from './useTaskBoardFilters'

interface CwdItem {
  cwd: string
  taskCount: number
  lastActivity?: number | null
}

interface TaskBoardFiltersProps {
  filters: UseTaskBoardFiltersReturn
  activeCwd: string
  cwdItems: CwdItem[]
  searchRef: React.RefObject<HTMLInputElement>
  /** Per-status task counts for display on chips */
  statusCounts?: Record<string, number>
}

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending',
  in_progress: 'In Progress',
  blocked: 'Blocked',
  done: 'Done',
}

// Simple hash for cwd path (for stable testid)
function cwdHash(cwd: string): string {
  return cwd.replace(/[^a-zA-Z0-9]/g, '_').slice(-20)
}

export function TaskBoardFilters({
  filters,
  activeCwd,
  cwdItems,
  searchRef,
  statusCounts,
}: TaskBoardFiltersProps) {
  const { statusParams, fromParam, toParam, searchParam, hasActiveFilters } = filters

  const activeStatusChips =
    statusParams.length > 0 && statusParams.length < ALL_STATUSES.length ? statusParams : []

  return (
    <div>
      {/* Filter bar */}
      <div
        data-testid="task-filter-bar"
        style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', flexWrap: 'wrap' }}
      >
        {/* CWD selector */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
          <label htmlFor="cwd-select" style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
            Project
          </label>
          <select
            id="cwd-select"
            data-testid="cwd-select"
            value={activeCwd}
            onChange={(e) => filters.setCwd(e.target.value)}
            style={{
              padding: '5px 8px',
              fontSize: '12px',
              fontFamily: 'var(--font-mono)',
              background: 'var(--bg-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              color: 'var(--ink-0)',
              minWidth: '200px',
              maxWidth: '340px',
            }}
          >
            {cwdItems.length === 0 ? (
              <option value="">No projects found</option>
            ) : (
              cwdItems.map(({ cwd, taskCount }) => (
                <option key={cwd} value={cwd} data-testid={`cwd-option-${cwdHash(cwd)}`}>
                  {/* T54-11: show task count suffix */}
                  {cwd.split('/').pop() ?? cwd}
                  {taskCount > 0 ? ` [${taskCount} tasks]` : ''}
                </option>
              ))
            )}
          </select>
        </div>

        {/* Status toggles */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
          <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>Status</span>
          <div style={{ display: 'flex', gap: '4px' }}>
            {ALL_STATUSES.map((status) => {
              const isActive = statusParams.length === 0 || statusParams.includes(status)
              return (
                <button
                  key={status}
                  data-testid={`status-filter-${status}`}
                  aria-pressed={isActive}
                  onClick={() => filters.toggleStatus(status)}
                  style={{
                    padding: '4px 10px',
                    fontSize: '11.5px',
                    background: isActive ? 'var(--accent)' : 'var(--bg-3)',
                    color: isActive ? '#1a0d07' : 'var(--ink-2)',
                    border: `1px solid ${isActive ? 'var(--accent-deep)' : 'var(--border-strong)'}`,
                    borderRadius: '999px',
                    cursor: 'pointer',
                    fontWeight: isActive ? 600 : 400,
                  }}
                >
                  {STATUS_LABEL[status] ?? status}
                  {statusCounts != null && statusCounts[status] != null && (
                    <span
                      style={{
                        marginLeft: '5px',
                        fontSize: '10px',
                        opacity: 0.75,
                        fontWeight: 400,
                      }}
                    >
                      ({statusCounts[status]})
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {/* Date range */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
          <label htmlFor="from-date" style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
            From
          </label>
          <input
            id="from-date"
            type="date"
            data-testid="date-from"
            value={fromParam}
            onChange={(e) => filters.setDateParam('from', e.target.value)}
            style={{
              padding: '5px 8px',
              fontSize: '12px',
              background: 'var(--bg-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              color: 'var(--ink-0)',
            }}
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
          <label htmlFor="to-date" style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
            To
          </label>
          <input
            id="to-date"
            type="date"
            data-testid="date-to"
            value={toParam}
            onChange={(e) => filters.setDateParam('to', e.target.value)}
            style={{
              padding: '5px 8px',
              fontSize: '12px',
              background: 'var(--bg-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              color: 'var(--ink-0)',
            }}
          />
        </div>

        {/* Search */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '3px',
            flex: 1,
            minWidth: '160px',
          }}
        >
          <label htmlFor="task-search" style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
            Search
          </label>
          <input
            ref={searchRef}
            id="task-search"
            data-testid="task-search"
            type="text"
            placeholder="Filter by title…"
            value={filters.searchInputValue}
            onChange={(e) => filters.setSearchInputValue(e.target.value)}
            style={{
              padding: '5px 8px',
              fontSize: '12px',
              background: 'var(--bg-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              color: 'var(--ink-0)',
            }}
          />
        </div>

        {/* T54-7: Clear filters button */}
        {hasActiveFilters && (
          <button
            data-testid="clear-filters"
            onClick={filters.clearFilters}
            style={{
              padding: '5px 12px',
              fontSize: '11.5px',
              background: 'var(--bg-3)',
              color: 'var(--ink-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              alignSelf: 'flex-end',
            }}
          >
            ✕ Clear
          </button>
        )}
      </div>

      {/* T54-8: Active filter chips */}
      {(activeStatusChips.length > 0 || fromParam || toParam || searchParam) && (
        <div
          style={{
            display: 'flex',
            gap: '6px',
            flexWrap: 'wrap',
            marginTop: '8px',
          }}
        >
          {activeStatusChips.length > 0 && (
            <span data-testid="filter-chip-status" style={chipStyle}>
              status: {activeStatusChips.map((s) => STATUS_LABEL[s] ?? s).join(', ')}
              <button
                onClick={() => {
                  ALL_STATUSES.forEach(() => {}) // clear status param
                  filters.clearFilters()
                }}
                style={chipXStyle}
                aria-label="Remove status filter"
              >
                ✕
              </button>
            </span>
          )}
          {fromParam && (
            <span data-testid="filter-chip-from" style={chipStyle}>
              from: {fromParam}
              <button
                onClick={() => filters.setDateParam('from', '')}
                style={chipXStyle}
                aria-label="Remove from date filter"
              >
                ✕
              </button>
            </span>
          )}
          {toParam && (
            <span data-testid="filter-chip-to" style={chipStyle}>
              to: {toParam}
              <button
                onClick={() => filters.setDateParam('to', '')}
                style={chipXStyle}
                aria-label="Remove to date filter"
              >
                ✕
              </button>
            </span>
          )}
          {searchParam && (
            <span data-testid="filter-chip-search" style={chipStyle}>
              search: {searchParam}
              <button
                onClick={() => filters.setSearchInputValue('')}
                style={chipXStyle}
                aria-label="Remove search filter"
              >
                ✕
              </button>
            </span>
          )}
        </div>
      )}
    </div>
  )
}

const chipStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  padding: '2px 8px',
  fontSize: '11px',
  fontFamily: 'var(--font-mono)',
  background: 'var(--accent-soft)',
  border: '1px solid var(--accent-line)',
  borderRadius: '999px',
  color: 'var(--ink-1)',
}

const chipXStyle: React.CSSProperties = {
  background: 'none',
  border: 'none',
  cursor: 'pointer',
  color: 'var(--ink-3)',
  fontSize: '10px',
  padding: '0 2px',
  lineHeight: 1,
}
