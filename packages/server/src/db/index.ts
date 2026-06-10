// Drizzle client factory — backed by `bun:sqlite`. Sprint 2 / T12.

import { Database } from 'bun:sqlite'
import { drizzle, type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as schema from './schema.js'

export type CcmDb = BunSQLiteDatabase<typeof schema>

export interface CreateDbOptions {
  /** Apply pending migrations on open. Defaults to true. */
  migrate?: boolean
  /** Override the migrations folder (mainly for tests). */
  migrationsFolder?: string
}

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_MIGRATIONS = resolve(HERE, './migrations')

/**
 * Open a SQLite file (or `:memory:`) and return a typed Drizzle client.
 * Applies migrations on open by default — call with `{ migrate: false }` if
 * you only want to inspect the schema without running DDL.
 */
export function createDb(
  path: string,
  options: CreateDbOptions = {},
): {
  db: CcmDb
  raw: Database
  close: () => void
} {
  const raw = new Database(path)
  // Pragmas — sane defaults for a single-writer local DB.
  raw.exec('PRAGMA journal_mode = WAL;')
  raw.exec('PRAGMA foreign_keys = ON;')
  raw.exec('PRAGMA synchronous = NORMAL;')

  const db = drizzle(raw, { schema })

  if (options.migrate !== false) {
    const migrationsFolder = options.migrationsFolder ?? DEFAULT_MIGRATIONS
    migrate(db, { migrationsFolder })
  }

  return {
    db,
    raw,
    close: () => raw.close(),
  }
}

export { schema }
export * from './schema.js'
