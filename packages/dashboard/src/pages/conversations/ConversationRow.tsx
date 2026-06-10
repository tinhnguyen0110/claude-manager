/**
 * ConversationRow — single conversation row (Sprint 72 T72-5).
 * Shows: id (short), startedAt date, lastActiveAt relative, messageCount, sizeBytes formatted.
 * data-testid="conv-row-{id}"
 */
import type { ConversationSummary } from '../../api/client'
import { formatBytes, formatRelTime } from './conversation-format'

export interface ConversationRowProps {
  conv: ConversationSummary
  onClick: () => void
  isFirst: boolean
}

export function ConversationRow({ conv, onClick, isFirst }: ConversationRowProps) {
  const startedDate = new Date(conv.startedAt).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

  return (
    <tr
      data-testid={`conv-row-${conv.id}`}
      onClick={onClick}
      style={{ cursor: 'pointer' }}
      onMouseEnter={(e) => {
        ;(e.currentTarget as HTMLTableRowElement).style.background = 'var(--bg-3)'
      }}
      onMouseLeave={(e) => {
        ;(e.currentTarget as HTMLTableRowElement).style.background = ''
      }}
    >
      <td
        style={{
          padding: '9px 14px',
          fontFamily: 'var(--font-mono)',
          fontSize: '11.5px',
          color: 'var(--ink-2)',
          borderBottom: '1px solid var(--border-soft)',
        }}
      >
        {conv.id.slice(0, 14)}
      </td>
      <td
        style={{
          padding: '9px 14px',
          color: 'var(--ink-3)',
          fontFamily: 'var(--font-mono)',
          fontSize: '11.5px',
          borderBottom: '1px solid var(--border-soft)',
        }}
      >
        {startedDate}
      </td>
      <td
        style={{
          padding: '9px 14px',
          color: 'var(--ink-3)',
          fontFamily: 'var(--font-mono)',
          fontSize: '11.5px',
          borderBottom: '1px solid var(--border-soft)',
        }}
      >
        {formatRelTime(conv.lastActiveAt)}
      </td>
      <td
        style={{
          padding: '9px 14px',
          fontFamily: 'var(--font-mono)',
          fontSize: '11.5px',
          borderBottom: '1px solid var(--border-soft)',
        }}
      >
        {conv.messageCount.toLocaleString()}
      </td>
      <td
        style={{
          padding: '9px 14px',
          fontFamily: 'var(--font-mono)',
          fontSize: '11.5px',
          color: 'var(--ink-2)',
          borderBottom: '1px solid var(--border-soft)',
        }}
      >
        {formatBytes(conv.sizeBytes)}
      </td>
      <td
        style={{
          padding: '9px 14px',
          borderBottom: '1px solid var(--border-soft)',
          color: 'var(--ink-3)',
        }}
      >
        →
      </td>
    </tr>
  )
}
