/**
 * Sprint 29 T29-1 — Context injection types + Zod schema.
 *
 * Context injection: when a hook decides to inject context into Claude's window,
 * do it in a budget-aware, priority-ordered way.
 *
 * tokensEstimate is caller-provided — no tokenization in this module.
 * (Real tiktoken/cl100k integration deferred to Sprint 29B.)
 */

import { z } from 'zod'

// ─── Types ────────────────────────────────────────────────────────────────────

export type InjectionPriority = 'critical' | 'suggested' | 'nice-to-have'

export type InjectionStrategy =
  | 'prepend' // insert before baseContext
  | 'append' // insert after baseContext
  | 'replace-section' // find ## heading, replace content; missing section → append
  | 'smart-merge' // MVP: same as prepend; dedup + embedding-based merge in Sprint 29B

export interface Injection {
  id: string
  content: string
  priority: InjectionPriority
  strategy: InjectionStrategy
  /** Section name for replace-section strategy (e.g. 'Context') */
  section?: string
  /**
   * Estimated token count for this injection.
   * Caller-provided — we don't tokenize here.
   * Rule of thumb: 1 token ≈ 4 chars (English text).
   */
  tokensEstimate: number
}

export interface InjectionPlan {
  injections: Injection[]
  /**
   * Total token budget for all injections.
   * critical injections can exceed this (with criticalOverflow flag).
   */
  budgetTokens: number
}

export interface InjectionResult {
  applied: Injection[]
  skipped: Injection[]
  finalContext: string
  tokensUsed: number
  /** True if a critical injection pushed past budgetTokens */
  criticalOverflow?: boolean
}

// ─── Zod schemas ──────────────────────────────────────────────────────────────

export const InjectionZ = z.object({
  id: z.string().min(1),
  content: z.string(),
  priority: z.enum(['critical', 'suggested', 'nice-to-have']),
  strategy: z.enum(['prepend', 'append', 'replace-section', 'smart-merge']),
  section: z.string().optional(),
  tokensEstimate: z.number().int().nonnegative(),
})

export const InjectionPlanZ = z.object({
  injections: z.array(InjectionZ),
  budgetTokens: z.number().int().nonnegative(),
})
