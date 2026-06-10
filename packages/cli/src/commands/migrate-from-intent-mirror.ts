/**
 * `ccm migrate --from intent-mirror` — Sprint 14 T14-5.
 *
 * Imports data from `~/.intent-mirror/state.db` into the local CCM SQLite DB.
 * Idempotent: re-running skips rows already imported (by original ID).
 *
 * Schema mapping (intent-mirror → CCM):
 *   sessions     → sessions    (id, startedAt←started_at, endedAt←last_seen_at, projectPath←cwd)
 *   plans        → plans       (id, sessionId, content←plan_markdown, createdAt)
 *   tasks        → tasks       (id, sessionId, title←subject, description, status, startedAt, completedAt)
 *   assumptions  → concerns    (id←derived, sessionId, category←risk, detail←statement, status)
 *   deviations   → deviations  (id, sessionId, planned, actual, reason, acknowledged)
 *   concerns     → concerns    (direct map)
 *   events       → DISCARDED   (JSONL tracing replaces; log count)
 *   tool_calls   → DISCARDED   (JSONL tracing replaces; log count)
 *   prompts      → DISCARDED   (in transcript JSONL; log count)
 *   mcp_bindings → DISCARDED   (no CCM equivalent; log warning)
 *   task_deps    → DISCARDED   (CCM doesn't model deps yet)
 *
 * Usage:
 *   ccm migrate --from intent-mirror [--source <path>] [--dry-run]
 */

import { join } from 'node:path'
import { homedir } from 'node:os'
import { existsSync } from 'node:fs'
import { resolvePaths, type PathOverrides } from '../lib/paths.js'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface MigrateFromIntentMirrorOpts extends PathOverrides {
  /** Path to intent-mirror state.db. Defaults to ~/.intent-mirror/state.db */
  sourcePath?: string
  /** Dry run — read source, plan migration, but write nothing to CCM DB. */
  dryRun?: boolean
}

export interface MigrationCounts {
  sessions: { imported: number; skipped: number }
  plans: { imported: number; skipped: number }
  tasks: { imported: number; skipped: number }
  concerns: { imported: number; skipped: number } // includes assumptions
  deviations: { imported: number; skipped: number }
  discarded: {
    events: number
    toolCalls: number
    prompts: number
    mcpBindings: number
    taskDeps: number
  }
}

export interface MigrateResult {
  dryRun: boolean
  sourcePath: string
  counts: MigrationCounts
  warnings: string[]
  durationMs: number
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export async function runMigrateFromIntentMirror(
  opts: MigrateFromIntentMirrorOpts = {},
): Promise<MigrateResult> {
  const startMs = Date.now()
  const paths = resolvePaths(opts)
  const home = opts.home ?? homedir()
  const sourcePath = opts.sourcePath ?? join(home, '.intent-mirror', 'state.db')
  const dryRun = opts.dryRun ?? false
  const warnings: string[] = []

  const counts: MigrationCounts = {
    sessions: { imported: 0, skipped: 0 },
    plans: { imported: 0, skipped: 0 },
    tasks: { imported: 0, skipped: 0 },
    concerns: { imported: 0, skipped: 0 },
    deviations: { imported: 0, skipped: 0 },
    discarded: { events: 0, toolCalls: 0, prompts: 0, mcpBindings: 0, taskDeps: 0 },
  }

  if (!existsSync(sourcePath)) {
    throw new Error(
      `intent-mirror database not found at ${sourcePath}. Is intent-mirror installed?`,
    )
  }

  // Open both databases
  const { Database } = await import('bun:sqlite')
  const src = new Database(sourcePath, { readonly: true })

  const ccmDbPath = join(paths.dataDir, 'ccm.db')
  if (!existsSync(ccmDbPath)) {
    throw new Error(`CCM database not found at ${ccmDbPath}. Run 'ccm serve' first to initialise.`)
  }
  const dest = dryRun ? null : new Database(ccmDbPath)
  if (dest) {
    dest.exec('PRAGMA journal_mode = WAL;')
    dest.exec('PRAGMA foreign_keys = ON;')
  }

  // intent-mirror stores timestamps as ISO date strings (e.g. "2026-04-19T12:50:54.200279+00:00")
  // CCM schema stores timestamps as INTEGER unix milliseconds.
  const toMs = (v: string | number | null): number | null => {
    if (v === null || v === undefined) return null
    if (typeof v === 'number') return v
    const ms = new Date(v).getTime()
    return isNaN(ms) ? null : ms
  }

  try {
    // ── sessions ──────────────────────────────────────────────────────────────
    const srcSessions = src
      .query(
        `
      SELECT id, started_at, last_seen_at, cwd, status FROM sessions
    `,
      )
      .all() as Array<{
      id: string
      started_at: string | number
      last_seen_at: string | number | null
      cwd: string | null
      status: string | null
    }>

    for (const row of srcSessions) {
      if (!dest) {
        counts.sessions.imported++
        continue
      }
      const exists = dest.query('SELECT id FROM sessions WHERE id = ?').get(row.id)
      if (exists) {
        counts.sessions.skipped++
        continue
      }
      const startedAt = toMs(row.started_at) ?? Date.now()
      const endedAt = toMs(row.last_seen_at)
      dest.run(
        `INSERT OR IGNORE INTO sessions (id, project_path, status, started_at, ended_at, token_input_total, token_output_total, cost_estimate)
         VALUES (?, ?, ?, ?, ?, 0, 0, 0)`,
        [row.id, row.cwd, row.status ?? 'ended', startedAt, endedAt],
      )
      counts.sessions.imported++
    }

    // ── plans ─────────────────────────────────────────────────────────────────
    const srcPlans = src
      .query(
        `
      SELECT id, session_id, plan_markdown, created_at FROM plans WHERE plan_markdown IS NOT NULL
    `,
      )
      .all() as Array<{
      id: string
      session_id: string
      plan_markdown: string
      created_at: string | number
    }>

    for (const row of srcPlans) {
      if (!dest) {
        counts.plans.imported++
        continue
      }
      const exists = dest.query('SELECT id FROM plans WHERE id = ?').get(row.id)
      if (exists) {
        counts.plans.skipped++
        continue
      }
      dest.run(
        `INSERT OR IGNORE INTO plans (id, session_id, content, version, created_at) VALUES (?, ?, ?, 1, ?)`,
        [row.id, row.session_id, row.plan_markdown, toMs(row.created_at) ?? Date.now()],
      )
      counts.plans.imported++
    }

    // ── tasks ─────────────────────────────────────────────────────────────────
    const srcTasks = src
      .query(
        `
      SELECT id, session_id, subject, description, status, created_at, started_at, completed_at, deleted_at
      FROM tasks WHERE deleted_at IS NULL
    `,
      )
      .all() as Array<{
      id: string
      session_id: string
      subject: string
      description: string | null
      status: string
      created_at: string | number
      started_at: string | number | null
      completed_at: string | number | null
      deleted_at: string | number | null
    }>

    for (const row of srcTasks) {
      if (!dest) {
        counts.tasks.imported++
        continue
      }
      const exists = dest.query('SELECT id FROM tasks WHERE id = ?').get(row.id)
      if (exists) {
        counts.tasks.skipped++
        continue
      }
      const cccStatus =
        row.status === 'completed'
          ? 'done'
          : row.status === 'in_progress'
            ? 'in_progress'
            : row.status === 'blocked'
              ? 'blocked'
              : 'pending'
      dest.run(
        `INSERT OR IGNORE INTO tasks (id, session_id, title, description, status, started_at, completed_at, tool_call_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
        [
          row.id,
          row.session_id,
          row.subject,
          row.description,
          cccStatus,
          toMs(row.started_at),
          toMs(row.completed_at),
        ],
      )
      counts.tasks.imported++
    }

    // ── assumptions → concerns ────────────────────────────────────────────────
    const srcAssumptions = src
      .query(
        `
      SELECT id, session_id, task_id, statement, risk, status, evidence, created_at FROM assumptions
    `,
      )
      .all() as Array<{
      id: string
      session_id: string
      task_id: string | null
      statement: string
      risk: string | null
      status: string
      evidence: string | null
      created_at: string | number
    }>

    for (const row of srcAssumptions) {
      const concernId = `im_assumption_${row.id}`
      if (!dest) {
        counts.concerns.imported++
        continue
      }
      const exists = dest.query('SELECT id FROM concerns WHERE id = ?').get(concernId)
      if (exists) {
        counts.concerns.skipped++
        continue
      }
      dest.run(
        `INSERT OR IGNORE INTO concerns (id, session_id, task_id, category, detail, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          concernId,
          row.session_id,
          row.task_id,
          row.risk ?? 'assumption',
          row.statement,
          row.status,
          toMs(row.created_at) ?? Date.now(),
        ],
      )
      counts.concerns.imported++
    }

    // ── concerns → concerns ───────────────────────────────────────────────────
    const srcConcerns = src
      .query(
        `
      SELECT id, session_id, category, detail, status, created_at FROM concerns
    `,
      )
      .all() as Array<{
      id: string
      session_id: string
      category: string | null
      detail: string | null
      status: string | null
      created_at: number
    }>

    for (const row of srcConcerns) {
      const concernId = `im_concern_${row.id}`
      if (!dest) {
        counts.concerns.imported++
        continue
      }
      const exists = dest.query('SELECT id FROM concerns WHERE id = ?').get(concernId)
      if (exists) {
        counts.concerns.skipped++
        continue
      }
      dest.run(
        `INSERT OR IGNORE INTO concerns (id, session_id, category, detail, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          concernId,
          row.session_id,
          row.category,
          row.detail,
          row.status,
          toMs(row.created_at) ?? Date.now(),
        ],
      )
      counts.concerns.imported++
    }

    // ── deviations → deviations ───────────────────────────────────────────────
    const srcDeviations = src
      .query(
        `
      SELECT id, session_id, task_id, planned, actual, reason, acknowledged, created_at FROM deviations
    `,
      )
      .all() as Array<{
      id: string
      session_id: string
      task_id: string | null
      planned: string | null
      actual: string | null
      reason: string | null
      acknowledged: number
      created_at: number
    }>

    for (const row of srcDeviations) {
      const devId = `im_deviation_${row.id}`
      if (!dest) {
        counts.deviations.imported++
        continue
      }
      const exists = dest.query('SELECT id FROM deviations WHERE id = ?').get(devId)
      if (exists) {
        counts.deviations.skipped++
        continue
      }
      dest.run(
        `INSERT OR IGNORE INTO deviations (id, session_id, task_id, planned, actual, reason, acknowledged, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          devId,
          row.session_id,
          row.task_id,
          row.planned,
          row.actual,
          row.reason,
          row.acknowledged ? 1 : 0,
          toMs(row.created_at) ?? Date.now(),
        ],
      )
      counts.deviations.imported++
    }

    // ── discarded tables ──────────────────────────────────────────────────────
    const evCount = (src.query('SELECT COUNT(*) as c FROM events').get() as { c: number }).c
    const tcCount = (src.query('SELECT COUNT(*) as c FROM tool_calls').get() as { c: number }).c
    const prCount = (src.query('SELECT COUNT(*) as c FROM prompts').get() as { c: number }).c
    const mcpCount = (src.query('SELECT COUNT(*) as c FROM mcp_bindings').get() as { c: number }).c
    const tdCount = (src.query('SELECT COUNT(*) as c FROM task_deps').get() as { c: number }).c
    counts.discarded.events = evCount
    counts.discarded.toolCalls = tcCount
    counts.discarded.prompts = prCount
    counts.discarded.mcpBindings = mcpCount
    counts.discarded.taskDeps = tdCount

    if (mcpCount > 0) {
      warnings.push(`mcp_bindings (${mcpCount} rows) discarded — no CCM equivalent yet`)
    }
    if (tdCount > 0) {
      warnings.push(
        `task_deps (${tdCount} rows) discarded — CCM doesn't model task dependencies yet`,
      )
    }
  } finally {
    src.close()
    if (dest) dest.close()
  }

  return {
    dryRun,
    sourcePath,
    counts,
    warnings,
    durationMs: Date.now() - startMs,
  }
}

// ─── Output formatter ─────────────────────────────────────────────────────────

export function formatMigrateFromIntentMirrorResult(result: MigrateResult): string {
  const lines: string[] = []
  if (result.dryRun) lines.push('DRY RUN — no writes to CCM DB\n')
  lines.push(`Source: ${result.sourcePath}`)
  lines.push(`Duration: ${result.durationMs}ms\n`)
  lines.push('Imported:')
  for (const [table, c] of Object.entries(result.counts)) {
    if (table === 'discarded') continue
    const r = c as { imported: number; skipped: number }
    lines.push(`  ${table.padEnd(12)} ${r.imported} imported, ${r.skipped} skipped`)
  }
  lines.push('\nDiscarded (tracing pipeline replaces):')
  const d = result.counts.discarded
  lines.push(`  events:     ${d.events}`)
  lines.push(`  tool_calls: ${d.toolCalls}`)
  lines.push(`  prompts:    ${d.prompts}`)
  lines.push(`  mcp_bindings: ${d.mcpBindings}`)
  if (result.warnings.length > 0) {
    lines.push('\nWarnings:')
    for (const w of result.warnings) lines.push(`  ⚠️  ${w}`)
  }
  lines.push('')
  return lines.join('\n')
}
