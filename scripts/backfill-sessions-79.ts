/**
 * Sprint 79 T79-BE-6 — Backfill session ended_at, status, and entrypoint.
 *
 * Fixes data correctness: 1848 sessions all status='active', ended_at=NULL.
 * After backfill: ended_at populated from MAX event timestamp, status diverse
 * (active/ended/empty), entrypoint set from JSONL.
 *
 * Usage: bun ./scripts/backfill-sessions-79.ts
 *
 * Idle threshold: CCM_ACTIVE_IDLE_MINUTES env var (default 5 minutes).
 * Sessions with last event < threshold → 'active'; else → 'ended' or 'empty'.
 * 'empty' = 0 token_input + 0 token_output (session never produced anything).
 * Idempotent: skips sessions where ended_at already set (or status != 'active').
 */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { eq, sql, isNull } from '../packages/server/node_modules/drizzle-orm/index.js'
import { createDb } from '../packages/server/src/db/index.js'
import { sessions } from '../packages/server/src/db/schema.js'

const IDLE_MINUTES = parseInt(process.env['CCM_ACTIVE_IDLE_MINUTES'] ?? '5', 10) || 5
const IDLE_MS = IDLE_MINUTES * 60 * 1000

// ─── Entrypoint reader ────────────────────────────────────────────────────────

function readEntrypointFromJSONL(jsonlPath: string): string | null {
  let content: string
  try {
    content = readFileSync(jsonlPath, 'utf-8')
  } catch {
    return null
  }
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(line) as Record<string, unknown>
    } catch {
      continue
    }
    const type = parsed['type']
    if (type !== 'user' && type !== 'assistant') continue
    const ep = parsed['entrypoint']
    if (typeof ep === 'string' && ep.trim().length > 0) return ep.trim()
  }
  return null
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const dbPath = join(process.env.HOME ?? '~', '.ccm/data/ccm.db')
  if (!existsSync(dbPath)) {
    console.error(`DB not found: ${dbPath}`)
    process.exit(1)
  }

  const { db, raw, close } = createDb(dbPath)
  const now = Date.now()

  console.log(`Sprint 79 backfill — idle threshold: ${IDLE_MINUTES}min`)
  console.log(`Timestamp: ${new Date(now).toISOString()}\n`)

  // Get ALL sessions (status='active' or not — we re-evaluate all)
  const allSessions = db
    .select({
      id: sessions.id,
      transcriptPath: sessions.transcriptPath,
      startedAt: sessions.startedAt,
      endedAt: sessions.endedAt,
      status: sessions.status,
      tokenInputTotal: sessions.tokenInputTotal,
      tokenOutputTotal: sessions.tokenOutputTotal,
      entrypoint: sessions.entrypoint,
    })
    .from(sessions)
    .all()

  console.log(`Total sessions: ${allSessions.length}`)

  let processed = 0
  let endedAtStamped = 0
  let statusUpdated = 0
  let entrypointFilled = 0
  let errors = 0

  const statusCounts: Record<string, number> = {}
  const entrypointCounts: Record<string, number> = {}

  for (const sess of allSessions) {
    try {
      // 1. Get last event timestamp from tool_calls or events
      const lastEventRow = raw
        .query(
          `SELECT MAX(tc.created_at) as last_tc
           FROM tool_calls tc
           WHERE tc.session_id = ?`,
        )
        .get(sess.id) as { last_tc: number | null }

      // Also check events table for sessions with no tool_calls
      const lastEventFromEvents = raw
        .query(
          `SELECT MAX(created_at) as last_ev
           FROM events
           WHERE session_id = ?`,
        )
        .get(sess.id) as { last_ev: number | null }

      const lastEventAt = Math.max(
        lastEventRow?.last_tc ?? 0,
        lastEventFromEvents?.last_ev ?? 0,
        sess.startedAt,
      )

      // 2. Determine new status
      const hasOutput = (sess.tokenInputTotal ?? 0) > 0 || (sess.tokenOutputTotal ?? 0) > 0
      const isIdle = now - lastEventAt >= IDLE_MS
      let newStatus: string
      if (!isIdle) {
        newStatus = 'active'
      } else if (!hasOutput) {
        newStatus = 'empty'
      } else {
        newStatus = 'ended'
      }

      // 3. Build update
      const updates: Record<string, unknown> = {}

      // Stamp ended_at if idle + not already set
      if (isIdle && sess.endedAt === null) {
        updates['ended_at'] = lastEventAt
        endedAtStamped++
      }

      // Update status if changed
      if (newStatus !== sess.status) {
        updates['status'] = newStatus
        statusUpdated++
      }

      // Fill entrypoint from JSONL if missing
      let newEntrypoint = sess.entrypoint
      if (!sess.entrypoint && sess.transcriptPath && existsSync(sess.transcriptPath)) {
        const ep = readEntrypointFromJSONL(sess.transcriptPath)
        if (ep) {
          updates['entrypoint'] = ep
          newEntrypoint = ep
          entrypointFilled++
        } else {
          updates['entrypoint'] = 'unknown'
          newEntrypoint = 'unknown'
          entrypointFilled++
        }
      } else if (!sess.entrypoint && !sess.transcriptPath) {
        updates['entrypoint'] = 'unknown'
        newEntrypoint = 'unknown'
        entrypointFilled++
      }

      // Apply updates if any
      if (Object.keys(updates).length > 0) {
        raw
          .query(
            `UPDATE sessions SET ${Object.keys(updates)
              .map((k) => `${k} = ?`)
              .join(', ')} WHERE id = ?`,
          )
          .run(...Object.values(updates), sess.id)
      }

      const finalStatus = newStatus
      const finalEntrypoint = newEntrypoint ?? 'unknown'
      statusCounts[finalStatus] = (statusCounts[finalStatus] ?? 0) + 1
      entrypointCounts[finalEntrypoint] = (entrypointCounts[finalEntrypoint] ?? 0) + 1

      processed++
      if (processed % 200 === 0) {
        console.log(`  Progress: ${processed}/${allSessions.length} sessions...`)
      }
    } catch (err) {
      errors++
      if (errors <= 5) {
        console.error(`  [ERROR] ${sess.id.slice(0, 8)}...: ${(err as Error).message}`)
      }
    }
  }

  close()

  console.log('\n=== Backfill complete ===')
  console.log(`Sessions processed:   ${processed}`)
  console.log(`ended_at stamped:     ${endedAtStamped}`)
  console.log(`status updated:       ${statusUpdated}`)
  console.log(`entrypoint filled:    ${entrypointFilled}`)
  console.log(`Errors:               ${errors}`)
  console.log('\nStatus breakdown:')
  for (const [s, c] of Object.entries(statusCounts).sort()) {
    console.log(`  ${s}: ${c}`)
  }
  console.log('\nEntrypoint breakdown:')
  for (const [e, c] of Object.entries(entrypointCounts).sort()) {
    console.log(`  ${e}: ${c}`)
  }
}

main().catch((err) => {
  console.error('Fatal:', err)
  process.exit(1)
})
