// Drizzle Kit config — used by `bunx drizzle-kit generate` to materialise
// migrations under `src/db/migrations/`.
//
// Rollback strategy (v1):
//   `drizzle-kit drop` removes the latest migration file. Since CCM data is
//   local + low-value (single-user dev tool), the recovery path is:
//     1. Stop the server.
//     2. `rm ~/.ccm/data/ccm.db` (or copy aside).
//     3. Restart — migrations replay from scratch.
//   When v2 / postgres lands we swap to forward-only migrations + backups.

import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  dialect: 'sqlite',
  // For dev / migration generation we just point at a throwaway file.
  dbCredentials: {
    url: process.env['CCM_DB_URL'] ?? './.ccm-dev.db',
  },
  strict: true,
  verbose: false,
})
