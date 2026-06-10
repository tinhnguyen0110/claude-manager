/**
 * SessionStats — Sprint 40 T40-3: 4-card stat strip per template s02-session-live.
 * Sprint 52B T52B-1: refactored to use shared StatTile primitive (Sprint 51).
 * Sprint 52B T52B-2: replaced "Deviation" placeholder with "Errors" card.
 *
 * Cards:
 *   1. Tokens used  — N k / 200k (Sonnet 4.6 default context window) + progress bar (children)
 *   2. Estimated cost — $X.XX + sub "in: Xk · out: Yk"
 *   3. Active task — title + sub "step X of Y" (ReactNode value — multi-line clamp)
 *   4. Errors — session.errorCount, red when > 0 (Sprint 52A field, ?? 0 for old payloads)
 */
import type { Session, Task } from '../../api/client'
import { StatTile } from '../../components/StatTile'
import { formatCurrency } from '../../lib/format'

const CONTEXT_WINDOW_TOKENS = 200_000 // Sonnet 4.6 / Opus 4.7 default

function formatNumK(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

// ─── Token progress bar ───────────────────────────────────────────────────────

function TokenProgressBar({ pct }: { pct: number }) {
  return (
    <div
      style={{
        height: '4px',
        background: 'var(--bg-4)',
        borderRadius: '999px',
        overflow: 'hidden',
        marginTop: '4px',
      }}
    >
      <div
        style={{
          height: '100%',
          width: `${pct}%`,
          background: pct > 80 ? 'var(--warn)' : 'var(--accent)',
          borderRadius: '999px',
          transition: 'width 0.3s',
        }}
      />
    </div>
  )
}

// ─── Active task value node ───────────────────────────────────────────────────

function ActiveTaskValue({ title }: { title: string | undefined }) {
  return (
    <span
      style={{
        fontSize: '13px',
        fontFamily: 'var(--font-sans)',
        fontWeight: 500,
        color: 'var(--ink-0)',
        lineHeight: 1.2,
        display: '-webkit-box',
        WebkitLineClamp: 2,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden',
      }}
    >
      {title ?? '—'}
    </span>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export interface SessionStatsProps {
  session: Session & { errorCount?: number }
  tasks: Task[]
  'data-testid'?: string
}

export function SessionStats({ session, tasks, 'data-testid': testId }: SessionStatsProps) {
  const tokensTotal = session.tokenInputTotal + session.tokenOutputTotal
  const usagePct = Math.min(100, Math.round((tokensTotal / CONTEXT_WINDOW_TOKENS) * 100))

  // Active task = first non-done task
  const activeTask = tasks.find((t) => t.status !== 'done')
  const doneCount = tasks.filter((t) => t.status === 'done').length

  // Errors — Sprint 52A field, ?? 0 for old server payloads
  const errorCount = session.errorCount ?? 0

  return (
    <div
      data-testid={testId ?? 'session-stats'}
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(4, 1fr)',
        gap: '10px',
        marginBottom: '14px',
      }}
    >
      {/* 1. Tokens used + progress bar (via children slot) */}
      <StatTile
        label="Tokens used"
        value={formatNumK(tokensTotal)}
        unit={`/ ${formatNumK(CONTEXT_WINDOW_TOKENS)}`}
        testId="stat-tokens"
      >
        <TokenProgressBar pct={usagePct} />
      </StatTile>

      {/* 2. Estimated cost */}
      <StatTile
        label="Estimated cost"
        value={
          (session.costEstimate ?? 0) > 0 ? formatCurrency(session.costEstimate ?? 0) : '$0.00'
        }
        testId="stat-cost"
        delta={`in: ${formatNumK(session.tokenInputTotal)} · out: ${formatNumK(session.tokenOutputTotal)}`}
      />

      {/* 3. Active task — ReactNode value (multi-line clamp) */}
      <StatTile
        label="Active task"
        value={<ActiveTaskValue title={activeTask?.title} />}
        testId="stat-active-task"
        delta={
          tasks.length > 0
            ? `step ${doneCount + (activeTask ? 1 : 0)} of ${tasks.length}`
            : 'no tasks yet'
        }
      />

      {/* 4. Errors (replaces Deviation placeholder — Sprint 52B T52B-2) */}
      <StatTile
        label="Errors"
        value={String(errorCount)}
        numericValue={errorCount}
        testId="stat-errors-count"
        {...(errorCount > 0
          ? { delta: 'view errors', deltaDir: 'down' as const }
          : { delta: 'no errors', deltaDir: 'neutral' as const })}
      />
    </div>
  )
}
