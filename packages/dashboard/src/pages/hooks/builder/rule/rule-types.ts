/**
 * rule-types.ts — types + factories for RuleBuilder (Sprint 56B T56B-6 extraction).
 */
import type { Rule, MatcherCondition } from '../../../../api/client'

export type { Rule, MatcherCondition }

export type LeafKind = MatcherCondition['kind']
export const LEAF_KINDS: LeafKind[] = ['eq', 'ne', 'regex', 'in', 'contains']

export type RuleAction = 'allow' | 'block' | 'warn'
export const ACTIONS: RuleAction[] = ['allow', 'block', 'warn']

export function newLeaf(): MatcherCondition {
  return { kind: 'eq', field: 'tool_name', value: '' }
}

export function newRule(): Rule {
  return { id: `rule-${Date.now()}`, condition: newLeaf(), action: 'allow' }
}
