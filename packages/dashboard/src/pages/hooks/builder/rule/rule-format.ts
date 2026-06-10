/**
 * rule-format.ts — display helpers for RuleBuilder (Sprint 56B T56B-6 extraction).
 */
import type { RuleCondition, RuleAction } from '../../../../api/client'

export function conditionSummary(c: RuleCondition, depth = 0): string {
  if (depth > 2) return '…'
  if (c.kind === 'and' || c.kind === 'or') {
    return `(${c.children.map((ch) => conditionSummary(ch, depth + 1)).join(` ${c.kind.toUpperCase()} `)})`
  }
  if (c.kind === 'not') return `NOT ${conditionSummary(c.child, depth + 1)}`
  const val = c.value ?? c.pattern ?? (c.values ?? []).join(', ')
  return `${c.field} ${c.kind} '${val}'`
}

export function actionColor(action: RuleAction): string {
  return action === 'block' ? 'var(--err)' : action === 'warn' ? 'var(--warn)' : 'var(--ok)'
}

export function actionBg(action: RuleAction): string {
  return action === 'block'
    ? 'var(--err-soft)'
    : action === 'warn'
      ? 'var(--warn-soft)'
      : 'var(--ok-soft)'
}
