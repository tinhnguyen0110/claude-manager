/**
 * Sprint 35 T35-4 — Reference graph DB store.
 *
 * CRUD over the `references` table.
 * replaceRefsForEntity is TRANSACTIONAL: delete + insert in single SQLite tx.
 */

import { and, eq, sql } from 'drizzle-orm'
import type { CcmDb } from '../db/index.js'
import { references } from '../db/schema.js'
import type { Reference, RefKind, LinkType } from './types.js'
import { makeRefId } from './types.js'

// ─── Row → Reference ──────────────────────────────────────────────────────────

function rowToRef(row: typeof references.$inferSelect): Reference {
  return {
    id: row.id,
    fromKind: row.fromKind as RefKind,
    fromId: row.fromId,
    toKind: row.toKind as RefKind,
    toId: row.toId,
    linkType: row.linkType as LinkType,
    createdAt: row.createdAt,
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Replace all outbound refs for an entity in a single transaction.
 * Delete existing refs where from_kind=fromKind AND from_id=fromId,
 * then insert the new set. Idempotent on re-run.
 */
export function replaceRefsForEntity(
  db: CcmDb,
  fromKind: RefKind,
  fromId: string,
  refs: Omit<Reference, 'id' | 'createdAt'>[],
): void {
  const now = Date.now()
  db.transaction((tx) => {
    // Delete all existing outbound refs for this entity
    tx.delete(references)
      .where(and(eq(references.fromKind, fromKind), eq(references.fromId, fromId)))
      .run()

    // Insert new refs
    for (const ref of refs) {
      const id = makeRefId(ref.fromKind, ref.fromId, ref.toKind, ref.toId, ref.linkType)
      try {
        tx.insert(references)
          .values({ id, ...ref, createdAt: now })
          .onConflictDoNothing() // UNIQUE constraint safety
          .run()
      } catch {
        // Skip invalid rows — don't fail the whole tx
      }
    }
  })
}

/**
 * Get all refs pointing TO a given entity. Paginated.
 */
export function getRefsTo(
  db: CcmDb,
  toKind: RefKind,
  toId: string,
  opts: { limit?: number; offset?: number } = {},
): { items: Reference[]; total: number } {
  const limit = opts.limit ?? 100
  const offset = opts.offset ?? 0
  const where = and(eq(references.toKind, toKind), eq(references.toId, toId))

  const totalRow = db
    .select({ count: sql<number>`COUNT(*)` })
    .from(references)
    .where(where)
    .get()
  const total = Number(totalRow?.count ?? 0)

  const items = db
    .select()
    .from(references)
    .where(where)
    .limit(limit)
    .offset(offset)
    .all()
    .map(rowToRef)

  return { items, total }
}

/**
 * Get all refs originating FROM a given entity. Paginated.
 */
export function getRefsFrom(
  db: CcmDb,
  fromKind: RefKind,
  fromId: string,
  opts: { limit?: number; offset?: number } = {},
): { items: Reference[]; total: number } {
  const limit = opts.limit ?? 100
  const offset = opts.offset ?? 0
  const where = and(eq(references.fromKind, fromKind), eq(references.fromId, fromId))

  const totalRow = db
    .select({ count: sql<number>`COUNT(*)` })
    .from(references)
    .where(where)
    .get()
  const total = Number(totalRow?.count ?? 0)

  const items = db
    .select()
    .from(references)
    .where(where)
    .limit(limit)
    .offset(offset)
    .all()
    .map(rowToRef)

  return { items, total }
}

/**
 * Return all "broken" refs (to_id not found in its entity table).
 * STUB: real impl deferred to Sprint 35D.
 * 35D will cross-join each to_kind with its entity manager to find orphans.
 */
export function getAllBroken(_db: CcmDb): Reference[] {
  return []
}
