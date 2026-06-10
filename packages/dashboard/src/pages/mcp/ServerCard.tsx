/**
 * ServerCard — MCP server card (Sprint 59 T59-2 extraction).
 * Sprint 59: Clone (T59-8) + Copy name (T59-9) + focused state (T59-10).
 * Sprint 61E T61E-2: Status pill — connected/error/disabled with tools count + latency.
 */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { client, type McpServerEntry } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { RESERVED_SERVERS, TypeBadge } from './mcp-format'

export interface ServerCardProps {
  server: McpServerEntry
  onEdit: (s: McpServerEntry) => void
  onDelete: (s: McpServerEntry) => void
  onClone: (s: McpServerEntry) => void
  focused?: boolean
}

export function ServerCard({
  server,
  onEdit,
  onDelete,
  onClone,
  focused = false,
}: ServerCardProps) {
  const isReserved = RESERVED_SERVERS.has(server.name)
  const preview =
    server.type === 'stdio' ? (server.command ?? '(no command)') : (server.url ?? '(no url)')
  const [copied, setCopied] = useState(false)

  // T61E-2: Fetch status with 30s cache
  const scope = server.scope as 'user' | 'project'
  const { data: statusData } = useQuery({
    queryKey: qk.mcpServers.status(scope, server.name),
    queryFn: async () => (await client.mcp.servers.status(scope, server.name)).data,
    staleTime: 30_000,
    retry: false,
  })

  function handleCopyName() {
    const feedback = () => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(server.name).then(feedback).catch(feedback)
    } else {
      feedback()
    }
  }

  return (
    <div
      data-testid={`server-card-${server.name}`}
      {...(focused ? { 'data-focused': 'true' } : {})}
      style={{
        background: 'var(--bg-2)',
        border: `1px solid ${focused ? 'var(--accent)' : 'var(--border)'}`,
        borderRadius: 'var(--r-3)',
        padding: '14px 16px',
        display: 'flex',
        alignItems: 'flex-start',
        gap: '12px',
        outline: focused ? '2px solid var(--accent)' : 'none',
        outlineOffset: '1px',
        transition: 'outline 80ms',
      }}
    >
      <div style={{ flexShrink: 0, paddingTop: '2px' }}>
        <TypeBadge type={server.type} />
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
          <span style={{ fontWeight: 600, fontSize: '13px', color: 'var(--ink-0)' }}>
            {server.name}
          </span>
          {isReserved && (
            <span
              style={{
                padding: '1px 6px',
                fontSize: '9.5px',
                background: 'var(--info-soft, var(--bg-3))',
                border: '1px solid var(--border)',
                borderRadius: '999px',
                color: 'var(--ink-3)',
                fontWeight: 500,
              }}
            >
              reserved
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
            {server.scope}
          </span>
        </div>
        <code
          style={{
            fontSize: '11px',
            fontFamily: 'var(--font-mono)',
            color: 'var(--ink-3)',
            display: 'block',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {preview}
        </code>

        {/* T61E-2: Status pill */}
        {statusData != null ? (
          <div
            data-testid="mcp-status-pill"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              marginTop: '4px',
              padding: '2px 8px',
              borderRadius: '999px',
              fontSize: '10.5px',
              fontFamily: 'var(--font-mono)',
              background:
                statusData.status === 'connected'
                  ? 'var(--ok-soft)'
                  : statusData.status === 'error'
                    ? 'var(--err-soft)'
                    : 'var(--bg-3)',
              border:
                statusData.status === 'connected'
                  ? '1px solid #2a4a2c'
                  : statusData.status === 'error'
                    ? '1px solid #4a262a'
                    : '1px solid var(--border-strong)',
              color:
                statusData.status === 'connected'
                  ? 'var(--ok)'
                  : statusData.status === 'error'
                    ? 'var(--err)'
                    : 'var(--ink-3)',
            }}
          >
            <span
              style={{
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                background:
                  statusData.status === 'connected'
                    ? 'var(--ok)'
                    : statusData.status === 'error'
                      ? 'var(--err)'
                      : 'var(--ink-4)',
                flexShrink: 0,
              }}
            />
            <span>{statusData.status}</span>
            {statusData.status === 'connected' && (
              <>
                <span style={{ color: 'var(--ink-3)' }}>·</span>
                <span data-testid="mcp-tools-count">{statusData.toolsCount} tools</span>
                {statusData.latencyMs != null && (
                  <>
                    <span style={{ color: 'var(--ink-3)' }}>·</span>
                    <span data-testid="mcp-latency-ms">{statusData.latencyMs}ms</span>
                  </>
                )}
              </>
            )}
            {statusData.status === 'error' && statusData.errorMessage && (
              <>
                <span style={{ color: 'var(--ink-3)' }}>·</span>
                <span
                  data-testid="mcp-error-message"
                  style={{
                    maxWidth: '160px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                  title={statusData.errorMessage}
                >
                  {statusData.errorMessage}
                </span>
              </>
            )}
          </div>
        ) : (
          <div
            data-testid="mcp-status-pill"
            style={{
              marginTop: '4px',
              fontSize: '10.5px',
              color: 'var(--ink-4)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            —
          </div>
        )}

        {isReserved && (
          <div
            style={{
              fontSize: '11px',
              color: 'var(--ink-3)',
              marginTop: '3px',
              fontStyle: 'italic',
            }}
          >
            Reserved — auto-registered by ccm init
          </div>
        )}
      </div>

      <div
        style={{
          display: 'flex',
          gap: '6px',
          flexShrink: 0,
          flexWrap: 'wrap',
          justifyContent: 'flex-end',
        }}
      >
        {/* T59-9: Copy name */}
        <button
          data-testid="mcp-copy-name"
          onClick={handleCopyName}
          title={copied ? 'Copied!' : `Copy name: ${server.name}`}
          style={{
            padding: '4px 8px',
            fontSize: '10.5px',
            background: copied ? 'var(--ok-soft)' : 'transparent',
            color: copied ? 'var(--ok)' : 'var(--ink-3)',
            border: `1px solid ${copied ? '#2a4a2c' : 'transparent'}`,
            borderRadius: 'var(--r-1)',
            cursor: 'pointer',
            fontFamily: 'var(--font-mono)',
          }}
        >
          {copied ? '✓' : '⎘'}
        </button>

        {/* T59-8: Clone */}
        <button
          data-testid="mcp-clone"
          onClick={() => onClone(server)}
          title={`Clone ${server.name}`}
          style={{
            padding: '4px 10px',
            fontSize: '11.5px',
            background: 'var(--bg-3)',
            color: 'var(--ink-2)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
          }}
        >
          Clone
        </button>

        <button
          data-testid={`edit-btn-${server.name}`}
          onClick={() => onEdit(server)}
          style={{
            padding: '4px 10px',
            fontSize: '11.5px',
            background: 'var(--bg-3)',
            color: 'var(--ink-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
          }}
        >
          Edit
        </button>
        <button
          data-testid={`delete-btn-${server.name}`}
          onClick={() => !isReserved && onDelete(server)}
          disabled={isReserved}
          title={
            isReserved
              ? 'CCM cannot be deleted from dashboard — would unregister own server'
              : `Delete ${server.name}`
          }
          style={{
            padding: '4px 8px',
            fontSize: '11.5px',
            background: isReserved ? 'var(--bg-1)' : 'transparent',
            color: isReserved ? 'var(--ink-4)' : 'var(--err)',
            border: `1px solid ${isReserved ? 'var(--border)' : 'transparent'}`,
            borderRadius: 'var(--r-2)',
            cursor: isReserved ? 'not-allowed' : 'pointer',
          }}
        >
          ✕
        </button>
      </div>
    </div>
  )
}
