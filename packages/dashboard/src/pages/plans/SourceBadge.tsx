/**
 * SourceBadge — "Plan Mode" badge for ExitPlanMode plans (Sprint 77 T77-FE-2, Sprint 78 T78-FE-1).
 * Shared between PlanCard and PlanPicker.
 *
 * Post-Sprint 77: only 'ExitPlanMode' source exists (legacy plans deleted on migration).
 * Badge renders for source='ExitPlanMode'; renders nothing for null/undefined.
 */

type PlanSource = 'ExitPlanMode'

export function SourceBadge({ source }: { source: PlanSource | null | undefined }) {
  if (source !== 'ExitPlanMode') return null
  return (
    <span
      data-testid="plan-source-badge"
      aria-label="Plan Mode"
      title="Created via Claude Code planning mode (Shift+Tab)"
      style={{
        padding: '1px 7px',
        fontSize: '10px',
        fontWeight: 600,
        background: 'var(--accent-soft)',
        border: '1px solid var(--accent-line)',
        borderRadius: '999px',
        color: 'var(--accent)',
        fontFamily: 'var(--font-mono)',
        letterSpacing: '.02em',
        flexShrink: 0,
      }}
    >
      Plan Mode
    </span>
  )
}
