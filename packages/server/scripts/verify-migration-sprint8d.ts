/**
 * Sprint 8D gate check — verify migration 0001_tracing-cursors applies cleanly.
 * Run with: bun run scripts/verify-migration-sprint8d.ts
 * Uses a COPY of the real DB (never modifies live data).
 *
 * Also proves idempotency: runs migrate() twice, checks __drizzle_migrations count stays at 2.
 */

import { Database } from 'bun:sqlite'
import { drizzle } from 'drizzle-orm/bun-sqlite'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as schema from '../src/db/schema.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const MIGRATIONS_FOLDER = resolve(HERE, '../src/db/migrations')
const COPY_PATH = '/tmp/ccm-sprint8d-verify.db'

// Copy live DB to temp
const { copyFileSync } = await import('node:fs')
copyFileSync(`${process.env.HOME}/.ccm/data/ccm.db`, COPY_PATH)
console.log(`Copied DB to ${COPY_PATH}`)

const raw = new Database(COPY_PATH)
raw.exec('PRAGMA journal_mode = WAL;')
raw.exec('PRAGMA foreign_keys = ON;')

// Count rows before migration
const beforeCnt = raw.query('SELECT COUNT(*) as cnt FROM events').get() as { cnt: number }
console.log(`events rows before migration: ${beforeCnt.cnt}`)

const db = drizzle(raw, { schema })

// First run
migrate(db, { migrationsFolder: MIGRATIONS_FOLDER })
console.log('First migrate() completed')

// Second run — idempotency proof
migrate(db, { migrationsFolder: MIGRATIONS_FOLDER })
console.log('Second migrate() completed (idempotency check)')

const migrationRows = raw.query('SELECT COUNT(*) as cnt FROM __drizzle_migrations').get() as {
  cnt: number
}
if (migrationRows.cnt !== 2) {
  console.error(
    `ERROR: expected 2 migration rows, got ${migrationRows.cnt} (double-apply detected)`,
  )
  process.exit(1)
}
console.log(`__drizzle_migrations rows: ${migrationRows.cnt} (idempotency OK)`)

// Verify row count preserved
const afterCnt = raw.query('SELECT COUNT(*) as cnt FROM events').get() as { cnt: number }
console.log(`events rows after migration: ${afterCnt.cnt}`)

if (beforeCnt.cnt !== afterCnt.cnt) {
  console.error('ERROR: row count changed!')
  process.exit(1)
}

const sample = raw
  .query('SELECT id, byte_offset, source_jsonl_path FROM events LIMIT 3')
  .all() as Array<{ id: number; byte_offset: null; source_jsonl_path: null }>
const allNull = sample.every((r) => r.byte_offset === null && r.source_jsonl_path === null)
if (!allNull) {
  console.error('ERROR: legacy rows have non-null tracing columns!')
  process.exit(1)
}
console.log('Legacy events have null byte_offset/source_jsonl_path: OK')

const cursorCnt = raw.query('SELECT COUNT(*) as cnt FROM file_cursors').get() as { cnt: number }
console.log(`file_cursors rows (expect 0): ${cursorCnt.cnt}`)

// Check columns exist
const evCols = (raw.query("PRAGMA table_info('events')").all() as Array<{ name: string }>).map(
  (c) => c.name,
)
const hasByteOffset = evCols.includes('byte_offset')
const hasSourcePath = evCols.includes('source_jsonl_path')
console.log(`events.byte_offset exists: ${hasByteOffset}`)
console.log(`events.source_jsonl_path exists: ${hasSourcePath}`)

if (!hasByteOffset || !hasSourcePath) {
  console.error('ERROR: missing columns on events table')
  process.exit(1)
}

raw.close()
console.log('\n✓ Sprint 8D migration verification PASSED (including idempotency)')
