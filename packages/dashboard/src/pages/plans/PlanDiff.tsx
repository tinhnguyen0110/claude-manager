/**
 * PlanDiff — Sprint 61D T61D-3.
 * Modal with side-by-side diff between two plan versions.
 * Client-side line-by-line diff using LCS (longest common subsequence).
 * T61D-6: renders each side with MarkdownRenderer for rich markdown display.
 */
import { useMemo } from 'react'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import { MarkdownRenderer } from './markdown-renderer'

export interface PlanDiffProps {
  prevContent: string
  prevVersion?: number
  currContent: string
  currVersion?: number
  onClose: () => void
}

// ─── LCS-based line diff ──────────────────────────────────────────────────────

type DiffKind = 'same' | 'removed' | 'added'

interface DiffLine {
  kind: DiffKind
  text: string
  /** paired line index in the other column (for alignment), -1 if unpaired */
  pairIdx: number
}

/** Simple LCS diff for two string arrays. Returns parallel left+right rows. */
function computeDiff(
  leftLines: string[],
  rightLines: string[],
): { left: DiffLine[]; right: DiffLine[] } {
  // Build LCS table
  const m = leftLines.length
  const n = rightLines.length
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0))
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (leftLines[i - 1] === rightLines[j - 1]) {
        dp[i]![j] = dp[i - 1]![j - 1]! + 1
      } else {
        dp[i]![j] = Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!)
      }
    }
  }

  // Backtrack
  const leftOut: DiffLine[] = []
  const rightOut: DiffLine[] = []

  let i = m
  let j = n
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && leftLines[i - 1] === rightLines[j - 1]) {
      leftOut.unshift({ kind: 'same', text: leftLines[i - 1]!, pairIdx: -1 })
      rightOut.unshift({ kind: 'same', text: rightLines[j - 1]!, pairIdx: -1 })
      i--
      j--
    } else if (j > 0 && (i === 0 || dp[i]![j - 1]! >= dp[i - 1]![j]!)) {
      // Added in right
      leftOut.unshift({ kind: 'same', text: '', pairIdx: -1 }) // placeholder
      rightOut.unshift({ kind: 'added', text: rightLines[j - 1]!, pairIdx: -1 })
      j--
    } else {
      // Removed from left
      leftOut.unshift({ kind: 'removed', text: leftLines[i - 1]!, pairIdx: -1 })
      rightOut.unshift({ kind: 'same', text: '', pairIdx: -1 }) // placeholder
      i--
    }
  }

  return { left: leftOut, right: rightOut }
}

// ─── DiffColumn ───────────────────────────────────────────────────────────────

function DiffColumn({
  lines,
  isRight,
  useMarkdown,
  fullContent,
}: {
  lines: DiffLine[]
  isRight: boolean
  useMarkdown: boolean
  fullContent: string
}) {
  if (useMarkdown) {
    // T61D-6: render full markdown on each side
    return (
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '12px 14px',
          background: 'var(--bg-1)',
          borderRadius: 'var(--r-2)',
          minWidth: 0,
        }}
      >
        <MarkdownRenderer content={fullContent} />
      </div>
    )
  }

  return (
    <div
      style={{
        flex: 1,
        overflowY: 'auto',
        fontFamily: 'var(--font-mono)',
        fontSize: '11.5px',
        lineHeight: 1.5,
        minWidth: 0,
      }}
    >
      {lines.map((line, idx) => {
        let bg = 'transparent'
        let color = 'var(--ink-1)'
        if (!isRight && line.kind === 'removed') {
          bg = 'rgba(220,60,60,0.15)'
          color = 'var(--err)'
        } else if (isRight && line.kind === 'added') {
          bg = 'rgba(40,180,80,0.15)'
          color = 'var(--ok)'
        } else if (line.text === '') {
          // placeholder row for alignment
          bg = 'rgba(128,128,128,0.05)'
        }

        return (
          <div
            key={idx}
            style={{
              display: 'flex',
              gap: '8px',
              padding: '1px 10px',
              background: bg,
              borderBottom: '1px solid var(--border)',
              minHeight: '18px',
            }}
          >
            <span
              style={{
                color: 'var(--ink-4)',
                userSelect: 'none',
                minWidth: '28px',
                textAlign: 'right',
                fontSize: '10px',
              }}
            >
              {line.text !== '' || line.kind !== 'same' ? idx + 1 : ''}
            </span>
            <span style={{ color, whiteSpace: 'pre', overflowX: 'auto', flex: 1 }}>
              {line.kind === 'removed' && !isRight ? '− ' : ''}
              {line.kind === 'added' && isRight ? '+ ' : ''}
              {line.text}
            </span>
          </div>
        )
      })}
    </div>
  )
}

// ─── PlanDiff ─────────────────────────────────────────────────────────────────

export function PlanDiff({
  prevContent,
  prevVersion,
  currContent,
  currVersion,
  onClose,
}: PlanDiffProps) {
  useEscapeKey(onClose)

  const { left, right } = useMemo(() => {
    const leftLines = prevContent.split('\n')
    const rightLines = currContent.split('\n')
    return computeDiff(leftLines, rightLines)
  }, [prevContent, currContent])

  const changedCount =
    left.filter((l) => l.kind === 'removed').length + right.filter((r) => r.kind === 'added').length

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Plan diff"
      data-testid="plan-diff-modal"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.6)',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--r-3)',
          width: 'min(96vw, 1100px)',
          height: 'min(90vh, 800px)',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: 'var(--sh-2)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 18px',
            borderBottom: '1px solid var(--border)',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Plan Diff</h2>
            <span
              style={{
                padding: '1px 8px',
                fontSize: '11px',
                background: changedCount > 0 ? 'var(--warn-soft)' : 'var(--ok-soft)',
                border: `1px solid ${changedCount > 0 ? '#4a3a1f' : '#2a4a2c'}`,
                borderRadius: '999px',
                color: changedCount > 0 ? 'var(--warn)' : 'var(--ok)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {changedCount === 0
                ? 'identical'
                : `${changedCount} change${changedCount !== 1 ? 's' : ''}`}
            </span>
          </div>
          <button
            onClick={onClose}
            aria-label="Close diff"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--ink-3)',
              cursor: 'pointer',
              fontSize: '18px',
            }}
          >
            ✕
          </button>
        </div>

        {/* Column headers */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1px 1fr',
            borderBottom: '1px solid var(--border)',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              padding: '7px 14px',
              fontSize: '11.5px',
              fontWeight: 600,
              color: 'var(--ink-2)',
              background: 'var(--bg-1)',
            }}
          >
            {prevVersion != null ? `v${prevVersion}` : 'Previous'}
            <span style={{ fontWeight: 400, color: 'var(--ink-3)', marginLeft: '6px' }}>
              ← older
            </span>
          </div>
          <div style={{ background: 'var(--border)' }} />
          <div
            style={{
              padding: '7px 14px',
              fontSize: '11.5px',
              fontWeight: 600,
              color: 'var(--ink-2)',
              background: 'var(--bg-1)',
            }}
          >
            {currVersion != null ? `v${currVersion}` : 'Current'}
            <span style={{ fontWeight: 400, color: 'var(--ok)', marginLeft: '6px' }}>← newer</span>
          </div>
        </div>

        {/* Diff body */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1px 1fr',
            flex: 1,
            overflow: 'hidden',
            minHeight: 0,
          }}
        >
          <DiffColumn lines={left} isRight={false} useMarkdown={false} fullContent={prevContent} />
          <div style={{ background: 'var(--border)' }} />
          <DiffColumn lines={right} isRight={true} useMarkdown={false} fullContent={currContent} />
        </div>
      </div>
    </div>
  )
}
