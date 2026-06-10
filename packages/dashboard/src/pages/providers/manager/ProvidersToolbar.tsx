/**
 * ProvidersToolbar — search input + sort select + scope chips (Sprint 85 T85-FE-1 extraction).
 * Extracted from ProvidersManager.tsx.
 * Preserves: providers-search-input, providers-sort, scope-global, scope-project data-testids.
 */

type Scope = 'global' | 'project'
type SortOption = 'active' | 'name' | 'type' | 'scope'

interface ProvidersToolbarProps {
  searchValue: string
  onSearchChange: (v: string) => void
  sort: SortOption
  onSortChange: (v: SortOption) => void
  scope: Scope
  onScopeChange: (s: Scope) => void
}

export function ProvidersToolbar({
  searchValue,
  onSearchChange,
  sort,
  onSortChange,
  scope,
  onScopeChange,
}: ProvidersToolbarProps) {
  return (
    <>
      {/* Search + sort */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
        <input
          data-testid="providers-search-input"
          type="search"
          aria-label="Search providers"
          value={searchValue}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Filter by name or type…"
          style={{
            flex: 1,
            minWidth: '160px',
            padding: '6px 10px',
            fontSize: '12.5px',
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-2)',
            color: 'var(--ink-1)',
            fontFamily: 'var(--font-mono)',
            boxSizing: 'border-box',
          }}
        />
        <select
          data-testid="providers-sort"
          value={sort}
          onChange={(e) => onSortChange(e.target.value as SortOption)}
          aria-label="Sort profiles"
          style={{
            padding: '6px 10px',
            fontSize: '12.5px',
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-2)',
            color: 'var(--ink-1)',
            cursor: 'pointer',
          }}
        >
          <option value="active">Sort: Active first</option>
          <option value="name">Sort: Name</option>
          <option value="type">Sort: Type</option>
          <option value="scope">Sort: Scope</option>
        </select>
      </div>

      {/* Scope chips */}
      <div style={{ display: 'flex', gap: '4px', marginBottom: '14px' }}>
        {(['global', 'project'] as const).map((s) => (
          <button
            key={s}
            onClick={() => onScopeChange(s)}
            data-testid={`scope-${s}`}
            style={{
              padding: '4px 12px',
              fontSize: '11.5px',
              background: scope === s ? 'var(--accent-soft)' : 'var(--bg-2)',
              color: scope === s ? 'var(--accent)' : 'var(--ink-2)',
              border: `1px solid ${scope === s ? 'var(--accent-line)' : 'var(--border)'}`,
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              textTransform: 'capitalize',
              fontWeight: scope === s ? 500 : 400,
            }}
          >
            {s}
          </button>
        ))}
      </div>
    </>
  )
}
