/**
 * Cursor read helpers — query file_cursors table.
 *
 * Writes happen via applyParseResult (db-writer.ts) inside transactions.
 * This module is READ-ONLY helpers for cold-start + watcher consumers.
 */

import { eq } from 'drizzle-orm'
import { fileCursors } from '../../db/schema.js'
import type { CcmDb } from '../../db/index.js'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface CursorRow {
  jsonlPath: string
  byteOffset: number
  lastUuid: string | null
  parsedLinesCount: number
  lastSeenSize: number
  updatedAt: number
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function getCursor(db: CcmDb, jsonlPath: string): CursorRow | null {
  const row = db.select().from(fileCursors).where(eq(fileCursors.jsonlPath, jsonlPath)).get()
  if (!row) return null
  return {
    jsonlPath: row.jsonlPath,
    byteOffset: row.byteOffset,
    lastUuid: row.lastUuid ?? null,
    parsedLinesCount: row.parsedLinesCount,
    lastSeenSize: row.lastSeenSize ?? 0,
    updatedAt: row.updatedAt,
  }
}

export function getAllCursors(db: CcmDb): CursorRow[] {
  return db
    .select()
    .from(fileCursors)
    .all()
    .map((row) => ({
      jsonlPath: row.jsonlPath,
      byteOffset: row.byteOffset,
      lastUuid: row.lastUuid ?? null,
      parsedLinesCount: row.parsedLinesCount,
      lastSeenSize: row.lastSeenSize ?? 0,
      updatedAt: row.updatedAt,
    }))
}

export function deleteCursor(db: CcmDb, jsonlPath: string): void {
  db.delete(fileCursors).where(eq(fileCursors.jsonlPath, jsonlPath)).run()
}
