/**
 * AgentCard — agent list card with actions (Sprint 57 T57-2 extraction).
 *
 * Sprint 57 additions:
 *   T57-8: Clone button — opens EditModal pre-filled with copy (onClone)
 *   T57-9: Copy name button — clipboard + "Copied" 2s toast
 *   T57-10: focused state — orange outline via focused prop
 */
import { useState } from 'react'
import type { AgentFile } from '../../api/client'
import { PROTECTED_AGENTS, ColorDot } from './agent-format'

export interface AgentCardProps {
  agent: AgentFile
  onEdit: (a: AgentFile) => void
  onDelete: (a: AgentFile) => void
  onClone: (a: AgentFile) => void
  focused?: boolean
}

export function AgentCard({ agent, onEdit, onDelete, onClone, focused = false }: AgentCardProps) {
  const isProtected = PROTECTED_AGENTS.has(agent.name)
  const [copied, setCopied] = useState(false)

  function handleCopyName() {
    const feedback = () => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(agent.name).then(feedback).catch(feedback)
    } else {
      feedback()
    }
  }

  return (
    <div
      data-testid={`agent-card-${agent.name}`}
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
      {/* Color dot */}
      <div style={{ paddingTop: '3px', flexShrink: 0 }}>
        <ColorDot color={agent.color ?? '#888'} />
      </div>

      {/* Content */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            marginBottom: '4px',
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontWeight: 600, fontSize: '13px', color: 'var(--ink-0)' }}>
            {agent.name}
          </span>
          {isProtected && (
            <span
              style={{
                padding: '1px 6px',
                fontSize: '9.5px',
                background: 'var(--err-soft)',
                border: '1px solid #4a262a',
                borderRadius: '999px',
                color: 'var(--err)',
                fontWeight: 600,
              }}
            >
              protected
            </span>
          )}
          {agent.model && (
            <span
              style={{
                padding: '1px 6px',
                fontSize: '10px',
                fontFamily: 'var(--font-mono)',
                background: 'var(--bg-3)',
                border: '1px solid var(--border)',
                borderRadius: '999px',
                color: 'var(--ink-2)',
              }}
            >
              {agent.model.split('-').slice(1, 3).join('-')}
            </span>
          )}
          <span
            style={{
              padding: '1px 6px',
              fontSize: '10px',
              background:
                agent.scope === 'project' ? 'var(--bg-3)' : 'var(--info-soft, var(--bg-3))',
              border: '1px solid var(--border)',
              borderRadius: '999px',
              color: 'var(--ink-3)',
            }}
          >
            {agent.scope}
          </span>
          {/* T61C-3: maxTurns badge */}
          {agent.maxTurns != null && (
            <span
              data-testid="agent-max-turns-badge"
              style={{
                padding: '1px 6px',
                fontSize: '10px',
                background: 'var(--bg-3)',
                border: '1px solid var(--border-strong)',
                borderRadius: '999px',
                color: 'var(--ink-3)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              max {agent.maxTurns}t
            </span>
          )}
          {/* T61C-3/T61C-7: isolated badge */}
          {agent.isolation === 'worktree' && (
            <span
              data-testid="agent-isolated"
              style={{
                padding: '1px 6px',
                fontSize: '10px',
                background: 'var(--info-soft, var(--bg-3))',
                border: '1px solid var(--border-strong)',
                borderRadius: '999px',
                color: 'var(--ink-2)',
                fontWeight: 500,
              }}
            >
              🔒 isolated
            </span>
          )}
          {/* T61C-3/T61C-6: background badge */}
          {agent.background === true && (
            <span
              data-testid="agent-background-badge"
              style={{
                padding: '1px 6px',
                fontSize: '10px',
                background: 'var(--bg-3)',
                border: '1px solid var(--border)',
                borderRadius: '999px',
                color: 'var(--ink-3)',
              }}
            >
              background
            </span>
          )}
        </div>
        <p
          style={{
            margin: 0,
            fontSize: '12px',
            color: 'var(--ink-2)',
            lineHeight: 1.4,
            overflow: 'hidden',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical' as React.CSSProperties['WebkitBoxOrient'],
          }}
        >
          {agent.description || <em style={{ color: 'var(--ink-3)' }}>No description</em>}
        </p>
      </div>

      {/* Actions */}
      <div
        style={{
          display: 'flex',
          gap: '6px',
          flexShrink: 0,
          flexWrap: 'wrap',
          justifyContent: 'flex-end',
        }}
      >
        {/* T57-9: Copy name */}
        <button
          data-testid="agent-copy-name"
          onClick={handleCopyName}
          title={copied ? 'Copied!' : `Copy name: ${agent.name}`}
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

        {/* T57-8: Clone */}
        <button
          data-testid="agent-clone"
          onClick={() => onClone(agent)}
          title={`Clone ${agent.name}`}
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
          data-testid={`edit-btn-${agent.name}`}
          onClick={() => onEdit(agent)}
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
          data-testid={`delete-btn-${agent.name}`}
          onClick={() => !isProtected && onDelete(agent)}
          disabled={isProtected}
          title={
            isProtected
              ? 'Architect cannot be deleted — would break the multi-agent system'
              : `Delete ${agent.name}`
          }
          style={{
            padding: '4px 8px',
            fontSize: '11.5px',
            background: isProtected ? 'var(--bg-1)' : 'transparent',
            color: isProtected ? 'var(--ink-4)' : 'var(--err)',
            border: `1px solid ${isProtected ? 'var(--border)' : 'transparent'}`,
            borderRadius: 'var(--r-2)',
            cursor: isProtected ? 'not-allowed' : 'pointer',
          }}
        >
          ✕
        </button>
      </div>
    </div>
  )
}
