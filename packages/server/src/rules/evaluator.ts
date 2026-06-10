/**
 * Sprint 25 T25-1 — Rule Engine MVP: pure evaluator function.
 *
 * Pure function: same input → same output. No side effects, no Date.now, no random.
 *
 * Defensive cases:
 *   - Unknown field → matcher returns false (no throw)
 *   - Invalid regex → returns false (try/catch)
 *   - Type mismatch (field is not a string) → false
 *   - Empty AND/OR → false (vacuous truth is bad UX for security rules)
 *   - Deeply nested AND/OR/NOT → correct (recursive)
 *
 * getField: supports dot-notation path like 'input.command' → payload.input.command
 */

import { z } from 'zod'

// ─── Public types ─────────────────────────────────────────────────────────────

export type Matcher =
  | { kind: 'eq'; field: string; value: string }
  | { kind: 'ne'; field: string; value: string }
  | { kind: 'regex'; field: string; pattern: string }
  | { kind: 'in'; field: string; values: string[] }
  | { kind: 'contains'; field: string; value: string }

export type Condition =
  | Matcher
  | { kind: 'and'; clauses: Condition[] }
  | { kind: 'or'; clauses: Condition[] }
  | { kind: 'not'; clause: Condition }

export type Action = 'allow' | 'block' | 'warn'

export interface Rule {
  id: string
  condition: Condition
  action: Action
  reason?: string
}

export interface EvalResult {
  matched: boolean
  action: Action
  reason?: string
}

// ─── Zod schemas for runtime validation ──────────────────────────────────────

const MatcherZ: z.ZodType<Matcher> = z.union([
  z.object({ kind: z.literal('eq'), field: z.string(), value: z.string() }),
  z.object({ kind: z.literal('ne'), field: z.string(), value: z.string() }),
  z.object({ kind: z.literal('regex'), field: z.string(), pattern: z.string() }),
  z.object({ kind: z.literal('in'), field: z.string(), values: z.array(z.string()) }),
  z.object({ kind: z.literal('contains'), field: z.string(), value: z.string() }),
])

export const ConditionZ: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    MatcherZ,
    z.object({ kind: z.literal('and'), clauses: z.array(ConditionZ) }),
    z.object({ kind: z.literal('or'), clauses: z.array(ConditionZ) }),
    z.object({ kind: z.literal('not'), clause: ConditionZ }),
  ]),
)

export const RuleZ = z.object({
  id: z.string().min(1),
  condition: ConditionZ,
  action: z.enum(['allow', 'block', 'warn']),
  reason: z.string().optional(),
})

// ─── Field access ─────────────────────────────────────────────────────────────

/**
 * Dot-notation field lookup: 'input.command' → payload.input.command.
 * Returns undefined if any segment is missing or not an object.
 */
export function getField(payload: Record<string, unknown>, field: string): unknown {
  const parts = field.split('.')
  let cur: unknown = payload
  for (const part of parts) {
    if (typeof cur !== 'object' || cur === null) return undefined
    cur = (cur as Record<string, unknown>)[part]
  }
  return cur
}

// ─── Evaluator ────────────────────────────────────────────────────────────────

/**
 * Evaluate a single condition against a payload.
 * Pure function: no side effects.
 */
export function evaluateCondition(cond: Condition, payload: Record<string, unknown>): boolean {
  switch (cond.kind) {
    case 'eq': {
      const val = getField(payload, cond.field)
      if (typeof val !== 'string') return false
      return val === cond.value
    }
    case 'ne': {
      const val = getField(payload, cond.field)
      if (typeof val !== 'string') return false
      return val !== cond.value
    }
    case 'regex': {
      const val = getField(payload, cond.field)
      if (typeof val !== 'string') return false
      try {
        return new RegExp(cond.pattern).test(val)
      } catch {
        // Invalid regex pattern → false (defensive, no crash)
        return false
      }
    }
    case 'in': {
      const val = getField(payload, cond.field)
      if (typeof val !== 'string') return false
      return cond.values.includes(val)
    }
    case 'contains': {
      const val = getField(payload, cond.field)
      if (typeof val !== 'string') return false
      return val.includes(cond.value)
    }
    case 'and': {
      // Empty AND → false (vacuous truth is bad UX for security rules)
      if (cond.clauses.length === 0) return false
      return cond.clauses.every((c) => evaluateCondition(c, payload))
    }
    case 'or': {
      // Empty OR → false
      if (cond.clauses.length === 0) return false
      return cond.clauses.some((c) => evaluateCondition(c, payload))
    }
    case 'not': {
      return !evaluateCondition(cond.clause, payload)
    }
    default: {
      // Unknown condition kind — safe default
      return false
    }
  }
}

/**
 * Evaluate a rule against a payload. Returns EvalResult with match status.
 *
 * If condition matches: {matched:true, action, reason?}
 * If not: {matched:false, action:'allow'} (default allow for unmatched)
 */
export function evaluateRule(rule: Rule, payload: Record<string, unknown>): EvalResult {
  const matched = evaluateCondition(rule.condition, payload)
  if (!matched) {
    return { matched: false, action: 'allow' }
  }
  return {
    matched: true,
    action: rule.action,
    ...(rule.reason !== undefined ? { reason: rule.reason } : {}),
  }
}
