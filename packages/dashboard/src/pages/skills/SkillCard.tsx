/**
 * SkillCard — skill list card with actions (Sprint 58 T58-2 extraction).
 *
 * Sprint 58 additions (mirrors Sprint 57 AgentCard):
 *   T58-8: Clone button
 *   T58-9: Copy name button
 *   T58-10: focused state — orange outline
 */
import { useState } from 'react'
import type { SkillFile } from '../../api/client'

export interface SkillCardProps {
  skill: SkillFile
  onEdit: (s: SkillFile) => void
  onDelete: (s: SkillFile) => void
  onClone: (s: SkillFile) => void
  focused?: boolean
}

export function SkillCard({ skill, onEdit, onDelete, onClone, focused = false }: SkillCardProps) {
  const fileCount = (skill.supportingFiles ?? []).length
  const [copied, setCopied] = useState(false)

  function handleCopyName() {
    const feedback = () => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(skill.name).then(feedback).catch(feedback)
    } else {
      feedback()
    }
  }

  return (
    <div
      data-testid={`skill-card-${skill.name}`}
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
      {/* Slash command pill */}
      <div style={{ flexShrink: 0, paddingTop: '2px' }}>
        <code
          style={{
            padding: '1px 6px',
            fontSize: '11px',
            fontFamily: 'var(--font-mono)',
            background: 'var(--accent-soft)',
            border: '1px solid var(--accent-line)',
            borderRadius: 'var(--r-1)',
            color: 'var(--accent)',
          }}
        >
          /{skill.name}
        </code>
      </div>

      {/* Content */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '4px',
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontWeight: 600, fontSize: '13px', color: 'var(--ink-0)' }}>
            {skill.name}
          </span>
          <span
            style={{
              padding: '1px 6px',
              fontSize: '10px',
              background:
                skill.scope === 'project' ? 'var(--bg-3)' : 'var(--info-soft, var(--bg-3))',
              border: '1px solid var(--border)',
              borderRadius: '999px',
              color: 'var(--ink-3)',
            }}
          >
            {skill.scope}
          </span>
          {/* T61B-3: Invoke mode badge */}
          <span
            data-testid="skill-invoke-mode"
            style={{
              padding: '1px 6px',
              fontSize: '10px',
              background: skill['disable-model-invocation']
                ? 'var(--warn-soft, var(--bg-3))'
                : 'var(--ok-soft, var(--bg-3))',
              border: `1px solid ${skill['disable-model-invocation'] ? '#4a3a1f' : '#2a4a2c'}`,
              borderRadius: '999px',
              color: skill['disable-model-invocation'] ? 'var(--warn)' : 'var(--ok)',
              fontWeight: 500,
            }}
          >
            {skill['disable-model-invocation'] ? 'Manual' : 'Auto'}
          </span>
          {/* T61B-3: Hidden badge */}
          {skill['user-invocable'] === false && (
            <span
              data-testid="skill-visibility"
              style={{
                padding: '1px 6px',
                fontSize: '10px',
                background: 'var(--bg-3)',
                border: '1px solid var(--border-strong)',
                borderRadius: '999px',
                color: 'var(--ink-3)',
                fontWeight: 500,
              }}
            >
              Hidden
            </span>
          )}
          {/* T61B-6: multi-file indicator */}
          {fileCount > 0 && (
            <span
              data-testid="skill-file-count"
              style={{
                padding: '1px 6px',
                fontSize: '10px',
                background: 'var(--bg-3)',
                border: '1px solid var(--border)',
                borderRadius: '999px',
                color: 'var(--ink-3)',
              }}
            >
              +{fileCount} file{fileCount !== 1 ? 's' : ''}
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
          {skill.description.split('\n')[0] || (
            <em style={{ color: 'var(--ink-3)' }}>No description</em>
          )}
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
        {/* T58-9: Copy name */}
        <button
          data-testid="skill-copy-name"
          onClick={handleCopyName}
          title={copied ? 'Copied!' : `Copy name: ${skill.name}`}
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

        {/* T58-8: Clone */}
        <button
          data-testid="skill-clone"
          onClick={() => onClone(skill)}
          title={`Clone ${skill.name}`}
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
          data-testid={`edit-btn-${skill.name}`}
          onClick={() => onEdit(skill)}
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
          data-testid={`delete-btn-${skill.name}`}
          onClick={() => onDelete(skill)}
          title={`Delete ${skill.name}`}
          style={{
            padding: '4px 8px',
            fontSize: '11.5px',
            background: 'transparent',
            color: 'var(--err)',
            border: '1px solid transparent',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
          }}
        >
          ✕
        </button>
      </div>
    </div>
  )
}
