/**
 * ConversationList — list of conversations with search + skeleton (Sprint 72 T72-2).
 * T72-6: search input (data-testid="conv-search-input")
 * T72-7: loading skeleton + empty states
 * Preserves: conversations-table testid.
 */
import { useDeferredValue, useState } from 'react'
import type { ConversationSummary } from '../../api/client'
import { ConversationRow } from './ConversationRow'

export interface ConversationListProps {
  conversations: ConversationSummary[]
  isLoading: boolean
  onSelect: (conv: ConversationSummary) => void
  noProjectSelected: boolean
}

function SkeletonRow({ i }: { i: number }) {
  return (
    <tr>
      {[40, 60, 35, 25, 30].map((w, j) => (
        <td key={j} style={{ padding: '10px 14px', borderBottom: '1px solid var(--border-soft)' }}>
          <span
            className="skeleton"
            style={{
              display: 'block',
              height: 13,
              width: `${w + (i % 3) * 10}%`,
              borderRadius: 'var(--r-1)',
            }}
          />
        </td>
      ))}
      <td style={{ padding: '10px 14px', borderBottom: '1px solid var(--border-soft)' }} />
    </tr>
  )
}

export function ConversationList({
  conversations,
  isLoading,
  onSelect,
  noProjectSelected,
}: ConversationListProps) {
  const [searchInput, setSearchInput] = useState('')
  const debouncedQ = useDeferredValue(searchInput)

  const filtered = debouncedQ
    ? conversations.filter(
        (c) =>
          c.id.toLowerCase().includes(debouncedQ.toLowerCase()) ||
          c.project.toLowerCase().includes(debouncedQ.toLowerCase()),
      )
    : conversations

  return (
    <div>
      {/* T72-6: Search input */}
      {!noProjectSelected && (
        <div style={{ marginBottom: '10px' }}>
          <input
            data-testid="conv-search-input"
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Filter conversations by ID…"
            aria-label="Filter conversations"
            style={{
              width: '100%',
              maxWidth: '340px',
              padding: '6px 10px',
              fontSize: '12.5px',
              background: 'var(--bg-2)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
              color: 'var(--ink-1)',
              boxSizing: 'border-box',
            }}
          />
        </div>
      )}

      {/* T72-7: Empty + loading states */}
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-3)',
          overflow: 'hidden',
        }}
      >
        {noProjectSelected ? (
          <div
            data-testid="conv-no-project"
            style={{
              padding: '32px',
              textAlign: 'center',
              color: 'var(--ink-3)',
              fontSize: '12px',
            }}
          >
            Select a project to see conversations.
          </div>
        ) : isLoading ? (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <tbody>
              {[0, 1, 2, 3, 4].map((i) => (
                <SkeletonRow key={i} i={i} />
              ))}
            </tbody>
          </table>
        ) : filtered.length === 0 ? (
          <div
            data-testid="conv-empty"
            style={{
              padding: '32px',
              textAlign: 'center',
              color: 'var(--ink-3)',
              fontSize: '12px',
            }}
          >
            {debouncedQ
              ? `No conversations match "${debouncedQ}"`
              : 'No conversations in this project yet.'}
          </div>
        ) : (
          <table
            data-testid="conversations-table"
            style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}
          >
            <thead>
              <tr>
                {['Conversation', 'Started', 'Last active', 'Messages', 'Size', ''].map((h, i) => (
                  <th
                    key={i}
                    style={{
                      textAlign: 'left',
                      fontSize: '10.5px',
                      textTransform: 'uppercase',
                      letterSpacing: '.07em',
                      color: 'var(--ink-3)',
                      fontWeight: 500,
                      padding: '8px 14px',
                      borderBottom: '1px solid var(--border)',
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((c, i) => (
                <ConversationRow
                  key={c.id}
                  conv={c}
                  onClick={() => onSelect(c)}
                  isFirst={i === 0}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
