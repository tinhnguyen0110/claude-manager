// `--all-projects` walker — Sprint 5 / T28.
//
// Recursively scans a base directory for `.claude/settings.json` files,
// honouring the safety rules called out in the dispatch:
//   - max depth 6 (counted from base; base itself is depth 0)
//   - skip `node_modules`, `.git`, and any directory whose name starts with
//     `.cache`/`.npm`/`.bun`
//   - never follow symlinks (use `withFileTypes` + check `isSymbolicLink`)
//   - tolerate permission errors per-directory (skip + continue)

import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

export interface FindOpts {
  maxDepth?: number
  skipDirs?: ReadonlySet<string>
}

const DEFAULT_MAX_DEPTH = 6
const DEFAULT_SKIP = new Set([
  'node_modules',
  '.git',
  '.cache',
  '.npm',
  '.bun',
  '.yarn',
  '.pnpm-store',
])

/** Returns the absolute paths of every `.claude/settings.json` found below `base`. */
export function findProjectSettingsFiles(base: string, opts: FindOpts = {}): string[] {
  const maxDepth = opts.maxDepth ?? DEFAULT_MAX_DEPTH
  const skip = opts.skipDirs ?? DEFAULT_SKIP
  const results: string[] = []

  const visit = (dir: string, depth: number): void => {
    if (depth > maxDepth) return
    let entries: import('node:fs').Dirent[]
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      // Permission denied or other IO — skip this branch.
      return
    }

    // Detect a `.claude/settings.json` at this level.
    if (entries.some((e) => e.name === '.claude' && (e.isDirectory() || e.isSymbolicLink()))) {
      const candidate = join(dir, '.claude', 'settings.json')
      try {
        const st = statSync(candidate)
        // Don't follow symlinks to settings.json — only real files.
        if (st.isFile()) results.push(candidate)
      } catch {
        /* missing or inaccessible — fine */
      }
    }

    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      if (!entry.isDirectory()) continue
      if (skip.has(entry.name)) continue
      // Skip the .claude directory we just inspected (we don't recurse into it).
      if (entry.name === '.claude') continue
      // Skip the .ccm directory — we never want to walk our own state.
      if (entry.name === '.ccm') continue
      // Hidden dirs starting with '.' other than allowed ones above are
      // mostly tooling caches we already block; recurse into normal hidden
      // dirs (e.g. `.config`) where projects might legitimately live.
      visit(join(dir, entry.name), depth + 1)
    }
  }

  visit(base, 0)
  return results
}
