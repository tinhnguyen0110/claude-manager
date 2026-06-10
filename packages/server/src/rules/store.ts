/**
 * Sprint 25C T25C-2 — Rules DB store.
 *
 * Simple CRUD over the `rules` table.
 * `condition` is stored as JSON.stringify(Condition) and parsed on read.
 */

import { eq } from 'drizzle-orm'
import type { CcmDb } from '../db/index.js'
import { rules } from '../db/schema.js'
import { ConditionZ } from './evaluator.js'
import type { Rule, Condition } from './evaluator.js'

// ─── Row → Rule conversion ────────────────────────────────────────────────────

function rowToRule(row: typeof rules.$inferSelect): Rule | null {
  let condition: Condition
  try {
    const parsed = ConditionZ.safeParse(JSON.parse(row.condition))
    if (!parsed.success) return null
    condition = parsed.data
  } catch {
    return null // corrupted row — skip
  }
  const rule: Rule = {
    id: row.id,
    condition,
    action: row.action as Rule['action'],
  }
  if (row.reason !== null && row.reason !== undefined) rule.reason = row.reason
  return rule
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function listRules(db: CcmDb): Rule[] {
  const rows = db.select().from(rules).all()
  return rows.flatMap((r) => {
    const rule = rowToRule(r)
    return rule !== null ? [rule] : []
  })
}

export function getRule(db: CcmDb, id: string): Rule | null {
  const row = db.select().from(rules).where(eq(rules.id, id)).get()
  if (!row) return null
  return rowToRule(row)
}

export function upsertRule(db: CcmDb, rule: Rule): void {
  const now = Date.now()
  db.insert(rules)
    .values({
      id: rule.id,
      condition: JSON.stringify(rule.condition),
      action: rule.action,
      reason: rule.reason ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: rules.id,
      set: {
        condition: JSON.stringify(rule.condition),
        action: rule.action,
        reason: rule.reason ?? null,
        updatedAt: now,
      },
    })
    .run()
}

export function deleteRule(db: CcmDb, id: string): boolean {
  const existing = db.select({ id: rules.id }).from(rules).where(eq(rules.id, id)).get()
  if (!existing) return false
  db.delete(rules).where(eq(rules.id, id)).run()
  return true
}
