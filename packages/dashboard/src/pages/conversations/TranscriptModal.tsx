/**
 * TranscriptModal — full transcript viewer (Sprint 72 T72-2 extraction).
 * Preserves: transcript-modal, transcript-messages testids.
 * Truncates to first 200 messages (large transcripts: 1914 msgs, 7MB).
 */
import { useQuery } from '@tanstack/react-query'
import { client, type ConversationSummary, type ConversationMessage } from '../../api/client'
import { formatBytes, ROLE_COLORS } from './conversation-format'

function MessageBubble({ msg }: { msg: ConversationMessage }) {
  const color = ROLE_COLORS[msg.role] ?? 'var(--ink-3)'
  return (
    <div
      style={{
        background: 'var(--bg-2)',
        border: `1px solid var(--border)`,
        borderLeft: `3px solid ${color}`,
        borderRadius: 'var(--r-2)',
        padding: '10px 12px',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          marginBottom: '6px',
          fontSize: '11px',
        }}
      >
        <span style={{ color, fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{msg.role}</span>
        <span style={{ color: 'var(--ink-3)', fontFamily: 'var(--font-mono)' }}>
          {msg.timestamp}
        </span>
        {msg.model && (
          <span style={{ color: 'var(--ink-3)', fontFamily: 'var(--font-mono)' }}>
            · {msg.model}
          </span>
        )}
        {msg.tools && msg.tools.length > 0 && (
          <span style={{ color: 'var(--c-bash)', fontFamily: 'var(--font-mono)' }}>
            · 🔧 {msg.tools.join(', ')}
          </span>
        )}
      </div>
      <div
        style={{
          fontSize: '12.5px',
          color: 'var(--ink-1)',
          whiteSpace: 'pre-wrap',
          lineHeight: 1.5,
          fontFamily: 'var(--font-mono)',
          maxHeight: '320px',
          overflow: 'auto',
        }}
      >
        {msg.content || <span style={{ color: 'var(--ink-4)' }}>(empty)</span>}
      </div>
    </div>
  )
}

export interface TranscriptModalProps {
  project: string
  summary: ConversationSummary
  onClose: () => void
}

export function TranscriptModal({ project, summary, onClose }: TranscriptModalProps) {
  const { data, isLoading } = useQuery({
    queryKey: ['conversations', 'detail', project, summary.id],
    queryFn: async () => (await client.conversations.get(project, summary.id)).data,
  })

  const messages = data?.messages ?? []

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Conversation transcript ${summary.id.slice(0, 8)}`}
      data-testid="transcript-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9000,
        background: 'rgba(0,0,0,0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
      }}
    >
      <div
        style={{
          background: 'var(--bg-1)',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--r-3)',
          width: '90vw',
          maxWidth: '1100px',
          height: '85vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '12px 18px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <div>
            <div style={{ fontSize: '13px', fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
              {summary.id}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--ink-3)', marginTop: '2px' }}>
              {summary.messageCount.toLocaleString()} messages · {formatBytes(summary.sizeBytes)} ·
              started {new Date(summary.startedAt).toLocaleString()}
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--ink-2)',
              cursor: 'pointer',
              fontSize: '20px',
            }}
          >
            ✕
          </button>
        </div>

        {/* Messages */}
        <div
          data-testid="transcript-messages"
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '14px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          {isLoading ? (
            <div style={{ color: 'var(--ink-3)' }}>Loading transcript…</div>
          ) : (
            messages.slice(0, 200).map((m, i) => <MessageBubble key={i} msg={m} />)
          )}
          {messages.length > 200 && (
            <div
              style={{
                padding: '10px',
                textAlign: 'center',
                fontSize: '11px',
                color: 'var(--ink-3)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              Showing first 200 of {messages.length} messages
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
