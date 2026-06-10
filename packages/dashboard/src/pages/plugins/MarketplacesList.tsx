/**
 * MarketplacesList — Marketplaces section (Sprint 63 T63-2 extraction).
 * Preserves all testids from PluginsManager.test.tsx:
 *   marketplace-card-{name}, delete-marketplace-{name},
 *   add-marketplace-btn, marketplaces-section, marketplaces-loading, marketplaces-empty
 */
import type { MarketplaceEntry } from '../../api/client'

const RESERVED_MARKETPLACES = new Set(['claude-plugins-official'])

export interface MarketplacesListProps {
  marketplaces: MarketplaceEntry[]
  isLoading: boolean
  onAdd: () => void
  onDelete: (m: MarketplaceEntry) => void
}

export function MarketplacesList({
  marketplaces,
  isLoading,
  onAdd,
  onDelete,
}: MarketplacesListProps) {
  return (
    <section data-testid="marketplaces-section">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '10px',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: 'var(--ink-0)' }}>
          Marketplaces{' '}
          <span
            style={{
              fontSize: '10.5px',
              color: 'var(--ink-3)',
              fontWeight: 400,
              fontFamily: 'var(--font-mono)',
              marginLeft: '6px',
            }}
          >
            {marketplaces.length}
          </span>
        </h2>
        <button
          data-testid="add-marketplace-btn"
          onClick={onAdd}
          style={{
            padding: '4px 12px',
            fontSize: '11.5px',
            background: 'var(--bg-3)',
            color: 'var(--ink-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
          }}
        >
          + Add Marketplace
        </button>
      </div>

      {isLoading ? (
        <div
          data-testid="marketplaces-loading"
          style={{ padding: '20px', textAlign: 'center', color: 'var(--ink-3)', fontSize: '12px' }}
        >
          Loading marketplaces…
        </div>
      ) : marketplaces.length === 0 ? (
        <div
          data-testid="marketplaces-empty"
          style={{ padding: '20px', textAlign: 'center', color: 'var(--ink-3)', fontSize: '12px' }}
        >
          Add a marketplace to get started
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {marketplaces.map((m) => {
            const isReserved = RESERVED_MARKETPLACES.has(m.name)
            return (
              <div
                key={m.name}
                data-testid={`marketplace-card-${m.name}`}
                style={{
                  background: 'var(--bg-2)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--r-2)',
                  padding: '10px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontWeight: 600, fontSize: '12.5px', color: 'var(--ink-0)' }}>
                      {m.name}
                    </span>
                    {isReserved && (
                      <span
                        style={{
                          padding: '1px 6px',
                          fontSize: '9.5px',
                          background: 'var(--ok-soft)',
                          border: '1px solid #2a4a2c',
                          borderRadius: '999px',
                          color: 'var(--ok)',
                          fontWeight: 500,
                        }}
                      >
                        Built-in
                      </span>
                    )}
                    <span
                      style={{
                        padding: '1px 6px',
                        fontSize: '10px',
                        background: 'var(--bg-3)',
                        border: '1px solid var(--border)',
                        borderRadius: '999px',
                        color: 'var(--ink-3)',
                      }}
                    >
                      {m.scope}
                    </span>
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '11px',
                      color: 'var(--ink-3)',
                      marginTop: '2px',
                    }}
                  >
                    {m.source.repo}
                  </div>
                </div>
                <button
                  data-testid={`delete-marketplace-${m.name}`}
                  onClick={() => !isReserved && onDelete(m)}
                  disabled={isReserved}
                  title={
                    isReserved
                      ? 'claude-plugins-official cannot be deleted — would remove built-in plugins'
                      : `Delete ${m.name}`
                  }
                  style={{
                    padding: '3px 8px',
                    fontSize: '11px',
                    background: 'transparent',
                    color: isReserved ? 'var(--ink-4)' : 'var(--err)',
                    border: `1px solid ${isReserved ? 'var(--border)' : 'transparent'}`,
                    borderRadius: 'var(--r-2)',
                    cursor: isReserved ? 'not-allowed' : 'pointer',
                  }}
                >
                  ✕
                </button>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
