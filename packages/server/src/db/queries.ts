// Query helpers — placeholder. Real helpers land alongside their consuming
// route handlers (Sprints 4–6). For now we expose the raw Drizzle client and
// the table set so callers can hand-write queries without indirection.

export { allTables } from './schema.js'
export { createDb, type CcmDb } from './index.js'
