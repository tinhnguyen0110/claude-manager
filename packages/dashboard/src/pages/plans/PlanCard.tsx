/**
 * PlanCard — single plan render with header + content (Sprint 55 T55-2 extraction).
 *
 * Sprint 55 features:
 *   T55-4: Copy content button with "Copied!" 2s feedback (plan-copy-content)
 *   T55-7: Download .md button (plan-download-md)
 *   T55-8: Raw/Rendered toggle (plan-toggle-raw)
 *   T55-9: Copy plan ID button (plan-copy-id)
 *   T55-10: Word count display (plan-word-count)
 *   T55-11: Version badge with guard (plan-version)
 * Sprint 77:
 *   T77-FE-2: source badge (ExitPlanMode → "Plan Mode" blue, legacy → "Legacy" grey)
 *   T77-FE-3: planFilePath display (non-clickable, basename only)
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Plan } from '../../api/client'
import { MarkdownRenderer } from './markdown-renderer'
import { absTime, wordCount, formatWordCount } from './plan-format'
import { SourceBadge } from './SourceBadge'
import { encodeProjectPath } from '../conversations/conversation-format'

// T77-FE-2/3: Sprint 77 schema additions (scaffold until BE ack + type regen)
// CEO scope update: only 'ExitPlanMode' source exists (legacy plans deleted on migration)
type PlanSource = 'ExitPlanMode'
// Use Omit to override existing source field (contracts may have broader type before regen)
type PlanWithMeta = Omit<Plan, 'source' | 'planFilePath'> & {
  source?: PlanSource | null
  planFilePath?: string | null
}

// ─── Copy button (reuses Sprint 52B pattern) ──────────────────────────────────

function CopyButton({
  value,
  label,
  copiedLabel,
  testId,
}: {
  value: string
  label: string
  copiedLabel?: string
  testId?: string
}) {
  const [copied, setCopied] = useState(false)

  function handleCopy() {
    const feedback = () => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
    if (navigator.clipboard) {
      navigator.clipboard
        .writeText(value)
        .then(feedback)
        .catch(() => fallback(value, feedback))
    } else {
      fallback(value, feedback)
    }
  }

  function fallback(text: string, cb: () => void) {
    try {
      const el = document.createElement('textarea')
      el.value = text
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
      cb()
    } catch {
      // silently skip
    }
  }

  return (
    <button
      data-testid={testId}
      onClick={handleCopy}
      style={{
        padding: '3px 10px',
        fontSize: '11px',
        background: copied ? 'var(--ok-soft)' : 'var(--bg-3)',
        color: copied ? 'var(--ok)' : 'var(--ink-2)',
        border: `1px solid ${copied ? '#2a4a2c' : 'var(--border-strong)'}`,
        borderRadius: 'var(--r-2)',
        cursor: 'pointer',
        fontFamily: 'var(--font-sans)',
        transition: 'background 0.15s, color 0.15s',
        whiteSpace: 'nowrap',
      }}
    >
      {copied ? (copiedLabel ?? '✓ Copied!') : label}
    </button>
  )
}

// ─── Download helper ──────────────────────────────────────────────────────────

function downloadMd(content: string, sessionId: string, version: number | undefined) {
  const filename =
    version != null
      ? `plan-${sessionId.slice(0, 8)}-v${version}.md`
      : `plan-${sessionId.slice(0, 8)}.md`
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  // Revoke after click fires (setTimeout 0 lets browser process the click first)
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

// ─── PlanCard ─────────────────────────────────────────────────────────────────

export interface PlanCardProps {
  plan: PlanWithMeta
  isActive?: boolean
  sessionId: string
  /** projectPath from the session — used to build the conversation deeplink. Optional. */
  projectPath?: string | null
}

// SourceBadge imported from ./SourceBadge (shared with PlanPicker — Sprint 78 T78-FE-1)

export function PlanCard({ plan, isActive = false, sessionId, projectPath }: PlanCardProps) {
  const navigate = useNavigate()
  const [isRaw, setIsRaw] = useState(false)
  const wc = wordCount(plan.content)

  return (
    <div
      data-testid={`plan-card-${plan.id}`}
      style={{
        background: 'var(--bg-2)',
        border: isActive ? '1px solid var(--accent-line)' : '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        overflow: 'hidden',
      }}
    >
      {/* Card header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 16px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-2)',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        {/* Left: version badge + source badge + active pill + timestamp + word count */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {/* T77-FE-2: source badge */}
          <SourceBadge source={plan.source} />
          {/* T55-11: version badge (guard: show only when version is defined) */}
          {plan.version != null && (
            <span
              data-testid="plan-version"
              style={{
                padding: '2px 8px',
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-line)',
                borderRadius: '999px',
                fontSize: '11px',
                fontFamily: 'var(--font-mono)',
                color: 'var(--accent)',
                fontWeight: 600,
              }}
            >
              v{plan.version}
            </span>
          )}
          {/* Active pill (latest version) */}
          {isActive && (
            <span
              data-testid={`active-${plan.id}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '1px 6px',
                borderRadius: '999px',
                fontSize: '10px',
                fontFamily: 'var(--font-mono)',
                background: 'var(--ok-soft)',
                border: '1px solid #2a4a2c',
                color: 'var(--ok)',
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: 'var(--ok)',
                  display: 'inline-block',
                }}
              />
              active
            </span>
          )}
          <span style={{ fontSize: '11.5px', color: 'var(--ink-3)' }}>
            {absTime(plan.createdAt)}
          </span>
          {/* T55-10: word count */}
          <span
            data-testid="plan-word-count"
            style={{ fontSize: '11px', color: 'var(--ink-3)', fontFamily: 'var(--font-mono)' }}
          >
            {formatWordCount(wc)}
          </span>
        </div>

        {/* Right: action buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          {/* T55-9: Copy plan ID */}
          <CopyButton
            value={plan.id}
            label="📋 ID"
            copiedLabel="✓ ID Copied!"
            testId="plan-copy-id"
          />

          {/* T55-4: Copy plan content — testid plan-copy-content (dispatch) + copy-{id} (back-compat) */}
          <CopyButton
            value={plan.content}
            label="⎘ Copy content"
            copiedLabel="✓ Copied!"
            testId="plan-copy-content"
          />

          {/* T55-7: Download .md */}
          <button
            data-testid="plan-download-md"
            onClick={() => downloadMd(plan.content, sessionId, plan.version)}
            style={{
              padding: '3px 10px',
              fontSize: '11px',
              background: 'var(--bg-3)',
              color: 'var(--ink-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              fontFamily: 'var(--font-sans)',
              whiteSpace: 'nowrap',
            }}
          >
            ↓ .md
          </button>

          {/* T86-FE-1: View conversation deeplink */}
          <button
            data-testid="view-conversation-link"
            onClick={() => {
              const params = new URLSearchParams({ open: sessionId })
              if (projectPath) params.set('project', encodeProjectPath(projectPath))
              navigate(`/conversations?${params.toString()}`)
            }}
            style={{
              padding: '3px 10px',
              fontSize: '11px',
              background: 'var(--bg-3)',
              color: 'var(--ink-2)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              fontFamily: 'var(--font-sans)',
              whiteSpace: 'nowrap',
            }}
            title="View conversation transcript"
          >
            💬 View conversation
          </button>

          {/* T55-8: Raw/Rendered toggle */}
          <button
            data-testid="plan-toggle-raw"
            onClick={() => setIsRaw((r) => !r)}
            style={{
              padding: '3px 10px',
              fontSize: '11px',
              background: isRaw ? 'var(--accent-soft)' : 'var(--bg-3)',
              color: isRaw ? 'var(--accent)' : 'var(--ink-2)',
              border: `1px solid ${isRaw ? 'var(--accent-line)' : 'var(--border-strong)'}`,
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              fontFamily: 'var(--font-sans)',
              whiteSpace: 'nowrap',
            }}
          >
            {isRaw ? '✨ Rendered' : '📄 Raw'}
          </button>
        </div>
      </div>

      {/* Plan content — sanitized markdown → React elements, NO dangerouslySetInnerHTML */}
      <div style={{ padding: '14px 16px' }}>
        {isRaw ? (
          <pre
            style={{
              margin: 0,
              fontFamily: 'var(--font-mono)',
              fontSize: '12px',
              color: 'var(--ink-1)',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              overflowX: 'auto',
            }}
          >
            {plan.content}
          </pre>
        ) : (
          <MarkdownRenderer content={plan.content} data-testid={`plan-content-${plan.id}`} />
        )}

        {/* T77-FE-3: planFilePath display (NOT a clickable link — security + cross-platform) */}
        {plan.planFilePath && (
          <div
            data-testid="plan-file-path"
            style={{
              marginTop: '10px',
              paddingTop: '8px',
              borderTop: '1px solid var(--border-soft)',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '11px',
              fontFamily: 'var(--font-mono)',
              color: 'var(--ink-3)',
            }}
          >
            <span>📄</span>
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                maxWidth: '400px',
              }}
              title={plan.planFilePath}
            >
              {/* Show basename only, truncate at 80 chars */}
              {plan.planFilePath.split(/[\\/]/).pop()?.slice(0, 80) ??
                plan.planFilePath.slice(0, 80)}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
