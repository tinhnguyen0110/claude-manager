/**
 * Subagent companion file discovery.
 *
 * Real path convention (verified against ~/.claude/projects/ on 2026-05-03):
 *   <rootDir>/<encoded-project>/<parentSessionUuid>/subagents/agent-<agentId>.jsonl
 *
 * Examples:
 *   ~/.claude/projects/-home-watercry/c1cc5de5-.../subagents/agent-ab9e59bd0a55fe134.jsonl
 *   ~/.claude/projects/-home-watercry-Disk-C-Data-inmobi/1b17b597-.../subagents/agent-ac0fcb5bc7b7a0688.jsonl
 *
 * `discoverSubagents` does a two-level glob:
 *   rootDir/<encoded>/<uuid>/subagents/agent-*.jsonl
 *
 * `isSubagentFile` does O(1) path parsing — no filesystem access.
 */

import { readdirSync, existsSync } from 'node:fs'
import { join, basename, dirname } from 'node:path'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface SubagentInfo {
  /** Absolute path to the subagent JSONL file */
  companionPath: string
  /** UUID of the parent session (extracted from directory name above subagents/) */
  parentSessionId: string
  /** Opaque agent ID (from filename: agent-<agentId>.jsonl) */
  agentId: string
}

// ─── isSubagentFile ───────────────────────────────────────────────────────────

const AGENT_FILENAME_RE = /^agent-([a-f0-9]{17})\.jsonl$/i
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * O(1) path parse. Returns SubagentInfo if `jsonlPath` matches the pattern
 * `<any>/<parentUuid>/subagents/agent-<id>.jsonl`, otherwise returns null.
 *
 * Does NOT access the filesystem.
 */
export function isSubagentFile(jsonlPath: string): SubagentInfo | null {
  const filename = basename(jsonlPath)
  const m = AGENT_FILENAME_RE.exec(filename)
  if (!m) return null

  const agentId = m[1]!
  const parentOfFile = dirname(jsonlPath) // <...>/subagents
  const parentName = basename(parentOfFile) // should be 'subagents'
  if (parentName !== 'subagents') return null

  const grandparent = dirname(parentOfFile) // <...>/<parentUuid>
  const parentSessionId = basename(grandparent)
  if (!UUID_RE.test(parentSessionId)) return null

  return { companionPath: jsonlPath, parentSessionId, agentId }
}

// ─── discoverSubagents ───────────────────────────────────────────────────────

/**
 * Synchronously walks `rootDir` two levels deep and discovers all subagent
 * companion files matching `<encoded>/<uuid>/subagents/agent-*.jsonl`.
 *
 * Returns empty array if rootDir doesn't exist or is not accessible.
 */
export async function discoverSubagents(rootDir: string): Promise<SubagentInfo[]> {
  if (!existsSync(rootDir)) return []

  const result: SubagentInfo[] = []

  let encodedDirs: string[]
  try {
    encodedDirs = readdirSync(rootDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => join(rootDir, d.name))
  } catch {
    return []
  }

  for (const encodedDir of encodedDirs) {
    let sessionDirs: string[]
    try {
      sessionDirs = readdirSync(encodedDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && UUID_RE.test(d.name))
        .map((d) => join(encodedDir, d.name))
    } catch {
      continue
    }

    for (const sessionDir of sessionDirs) {
      const subagentsDir = join(sessionDir, 'subagents')
      let companionFiles: string[]
      try {
        companionFiles = readdirSync(subagentsDir, { withFileTypes: true })
          .filter((f) => f.isFile() && AGENT_FILENAME_RE.test(f.name))
          .map((f) => join(subagentsDir, f.name))
      } catch {
        continue // subagents/ dir absent for this session
      }

      for (const companionPath of companionFiles) {
        const info = isSubagentFile(companionPath)
        if (info) result.push(info)
      }
    }
  }

  return result
}
