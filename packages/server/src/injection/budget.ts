/**
 * Sprint 29 T29-2 — Context injection budget enforcer.
 *
 * Pure function: InjectionPlan + baseContext → InjectionResult.
 *
 * Priority ordering: critical (0) > suggested (1) > nice-to-have (2).
 * Within the same priority, insertion order is preserved.
 *
 * Budget semantics:
 *   - non-critical: skipped when tokensUsed + tokensEstimate > budgetTokens
 *   - critical: ALWAYS applied (even if budget exceeded); sets criticalOverflow=true
 *
 * Strategies:
 *   - prepend: content + '\n' + context
 *   - append: context + '\n' + content
 *   - replace-section: find '## SectionName' heading, replace its content block;
 *       missing section → append
 *   - smart-merge: MVP = prepend; real dedup deferred to Sprint 29B
 */

import type { Injection, InjectionPlan, InjectionResult } from './types.js'

const PRIORITY_ORDER: Record<string, number> = {
  critical: 0,
  suggested: 1,
  'nice-to-have': 2,
}

/**
 * Apply injections to a base context string within the given token budget.
 * Returns the final context + accounting of what was applied/skipped.
 */
export function applyInjections(
  plan: InjectionPlan,
  baseContext: string,
): InjectionResult & { criticalOverflow?: boolean } {
  if (plan.injections.length === 0) {
    return { applied: [], skipped: [], finalContext: baseContext, tokensUsed: 0 }
  }

  // Sort by priority; stable within same priority (JS sort is stable since ES2019)
  const sorted = [...plan.injections].sort(
    (a, b) => PRIORITY_ORDER[a.priority]! - PRIORITY_ORDER[b.priority]!,
  )

  const applied: Injection[] = []
  const skipped: Injection[] = []
  let tokensUsed = 0
  let criticalOverflow = false
  let context = baseContext

  for (const inj of sorted) {
    const willFit = tokensUsed + inj.tokensEstimate <= plan.budgetTokens

    if (willFit || inj.priority === 'critical') {
      // Apply the injection per its strategy
      context = applyStrategy(context, inj)
      applied.push(inj)
      tokensUsed += inj.tokensEstimate
      if (inj.priority === 'critical' && !willFit) {
        criticalOverflow = true
      }
    } else {
      skipped.push(inj)
    }
  }

  return { applied, skipped, finalContext: context, tokensUsed, criticalOverflow }
}

// ─── Strategy implementations ─────────────────────────────────────────────────

function applyStrategy(context: string, inj: Injection): string {
  switch (inj.strategy) {
    case 'prepend':
      return inj.content + '\n' + context

    case 'append':
      return context + '\n' + inj.content

    case 'replace-section': {
      const sectionName = inj.section ?? inj.id
      // Match `## SectionName` (optional trailing space) followed by its content
      // (everything up to the next ## heading or end of string).
      // Multiline mode: ^ and $ match line boundaries.
      const re = new RegExp(
        `^##\\s+${escapeRegex(sectionName)}\\s*$([\\s\\S]*?)(?=^##\\s+|\\Z)`,
        'm',
      )
      if (re.test(context)) {
        return context.replace(re, `## ${sectionName}\n${inj.content}\n`)
      }
      // Section not found → append
      return context + `\n## ${sectionName}\n${inj.content}\n`
    }

    case 'smart-merge':
      // MVP: prepend. Real embedding-based dedup deferred to Sprint 29B.
      return inj.content + '\n' + context

    default:
      // Unknown strategy → prepend as safe fallback
      return inj.content + '\n' + context
  }
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
