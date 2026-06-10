/**
 * DB writer helper — applies a ParseResult to the database.
 *
 * Called by:
 *   - T5 watcher (live ingestion, after parse)
 *   - T6 cold-start catchup (batch replay, same signature)
 *
 * Design rules:
 *   - Synchronous: Drizzle bun-sqlite transactions are sync (NOT async).
 *     Do all async work (parseIncremental) BEFORE calling this.
 *   - Pure DB: no SSE, no logging side-effects. Caller handles those.
 *   - FK-safe: `ensureSession` upsert before FK-dependent inserts (ADR-003 pattern).
 *   - TodoWrite replace: upsert new tasks + delete obsolete ones (any task with
 *     id like `<sessionId>:todo:N` that is NOT in the new set).
 *   - agentId: merged into event payload as `_agent_id` (non-mutating clone).
 */

import { eq, sql, like, notInArray } from 'drizzle-orm'
import { events, fileCursors, plans, sessions, tasks, toolCalls } from '../../db/schema.js'
import type { CcmDb } from '../../db/index.js'
import type { ParseResult } from '../parser/jsonl-incremental.js'
import { routeLine } from '../parser/line-router.js'
import type { ExitPlanModeInsert } from '../parser/shapes/exit-plan-mode.js'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ApplyResult {
  eventsInserted: number
  toolCallsInserted: number
  tasksUpserted: number
  cursorUpdated: boolean
}

// ─── ensureSession (same ADR-003 pattern as routes/hooks.ts) ─────────────────

/**
 * Sprint 15B T15B-B5: extract agentRole from agentSetting JSONL lines.
 * agentSetting lines have: { type: 'agent-setting', agentSetting: 'be' | 'fe' | ... }
 */
function extractAgentRoleFromLines(lines: ParseResult['lines']): string | null {
  for (const line of lines) {
    if (line.type === 'agent-setting') {
      const role = line.raw['agentSetting']
      if (typeof role === 'string' && role.trim().length > 0) return role
    }
  }
  return null
}

/**
 * Sprint 15B T15B-B1 + Sprint 19A: ensureSession creates/updates a session row.
 * - If session doesn't exist: create with startedAt = JSONL first-line timestamp
 *   (NOT Date.now() — prevents all sessions showing the same cold-start duration).
 * - If session exists: COALESCE-update projectPath/agentRole/startedAt so
 *   the JSONL real start time wins if it's earlier than what's stored.
 */
function ensureSession(
  db: CcmDb,
  sessionId: string,
  now: number,
  projectPath?: string | null,
  agentRole?: string | null,
  jsonlStartedAt?: number | null,
): void {
  // Use JSONL timestamp as start time when available; fall back to ingestion time.
  // jsonlStartedAt is from the first JSONL line's `timestamp` field.
  const startedAt = jsonlStartedAt ?? now
  if (projectPath || agentRole || jsonlStartedAt) {
    db.insert(sessions)
      .values({
        id: sessionId,
        projectPath: projectPath ?? null,
        status: 'active',
        logLevel: null,
        modelProvider: null,
        startedAt,
        tokenInputTotal: 0,
        tokenOutputTotal: 0,
        costEstimate: 0,
        agentRole: agentRole ?? null,
      })
      .onConflictDoUpdate({
        target: sessions.id,
        set: {
          // Only update projectPath/agentRole if currently null
          projectPath: sql`COALESCE(${sessions.projectPath}, ${projectPath ?? null})`,
          agentRole: sql`COALESCE(${sessions.agentRole}, ${agentRole ?? null})`,
          // Sprint 19A: update startedAt to the EARLIER of current vs JSONL time
          startedAt: jsonlStartedAt
            ? sql`MIN(${sessions.startedAt}, ${jsonlStartedAt})`
            : sessions.startedAt,
        },
      })
      .run()
  } else {
    db.insert(sessions)
      .values({
        id: sessionId,
        projectPath: null,
        status: 'active',
        logLevel: null,
        modelProvider: null,
        startedAt,
        tokenInputTotal: 0,
        tokenOutputTotal: 0,
        costEstimate: 0,
        agentRole: null,
      })
      .onConflictDoNothing()
      .run()
  }
}

/**
 * Extract the most common/first non-null cwd from parsed JSONL lines (T15B-B1).
 * Used as sessions.project_path.
 */
function extractCwdFromLines(lines: ParseResult['lines']): string | null {
  for (const line of lines) {
    const cwd = line.raw['cwd']
    if (typeof cwd === 'string' && cwd.trim().length > 0) {
      return cwd
    }
  }
  return null
}

/**
 * Sprint 79 T79-BE-3: extract entrypoint from first user/assistant line that carries it.
 * The `entrypoint` field appears on every user/assistant JSONL line.
 * Values observed: 'cli' | 'sdk-py' | 'sdk-ts' | 'mcp' | 'unknown'
 * Returns null if no line carries the field (pre-backfill sessions).
 */
function extractEntrypointFromLines(lines: ParseResult['lines']): string | null {
  for (const line of lines) {
    if (line.type !== 'user' && line.type !== 'assistant') continue
    const ep = line.raw['entrypoint']
    if (typeof ep === 'string' && ep.trim().length > 0) return ep.trim()
  }
  return null
}

/**
 * Sprint 79 T79-BE-1: extract the latest (max) timestamp from parsed lines.
 * Used to stamp `ended_at` when a session goes idle.
 */
function extractLastTimestampFromLines(lines: ParseResult['lines']): number | null {
  let latest: number | null = null
  for (const line of lines) {
    const ts = line.raw['timestamp']
    if (typeof ts !== 'string') continue
    const ms = new Date(ts).getTime()
    if (isNaN(ms)) continue
    if (latest === null || ms > latest) latest = ms
  }
  return latest
}

/**
 * Sprint 19A: extract the earliest `timestamp` from JSONL lines.
 * Used to set sessions.started_at to the REAL session start time (from JSONL),
 * not the cold-start ingestion time. Prevents all sessions showing the same
 * "started 11:38 today" duration.
 */
function extractStartedAtFromLines(lines: ParseResult['lines']): number | null {
  let earliest: number | null = null
  for (const line of lines) {
    const ts = line.raw['timestamp']
    if (typeof ts !== 'string') continue
    const ms = new Date(ts).getTime()
    if (isNaN(ms)) continue
    if (earliest === null || ms < earliest) earliest = ms
  }
  return earliest
}

/**
 * Sprint 19A: accumulate token usage from assistant lines.
 * Returns {inputTokens, outputTokens} summed across all assistant messages
 * in this parse batch. Added to sessions.token_input_total / token_output_total
 * via SQL increment (so incremental parses accumulate correctly).
 */
function extractTokenUsageFromLines(lines: ParseResult['lines']): {
  inputTokens: number
  outputTokens: number
} {
  let inputTokens = 0
  let outputTokens = 0
  for (const line of lines) {
    if (line.type !== 'assistant') continue
    const msg = line.raw['message']
    if (typeof msg !== 'object' || msg === null) continue
    const usage = (msg as Record<string, unknown>)['usage']
    if (typeof usage !== 'object' || usage === null) continue
    const u = usage as Record<string, unknown>
    if (typeof u['input_tokens'] === 'number') inputTokens += u['input_tokens']
    if (typeof u['output_tokens'] === 'number') outputTokens += u['output_tokens']
    // cache_creation_input_tokens = new tokens added to cache (one-time cost) → include
    if (typeof u['cache_creation_input_tokens'] === 'number')
      inputTokens += u['cache_creation_input_tokens']
    // cache_read_input_tokens = same cached content reused per turn → EXCLUDE from sum
    // (summing would inflate by N-turns × cache_size, giving nonsensical totals)
  }
  return { inputTokens, outputTokens }
}

/**
 * Sprint 15B T15B-B2: extract tool_result items from user lines.
 * Sprint 69 T69-1: extended to include is_error + line timestamp for durationMs.
 *
 * Returns a map of tool_use_id → { output, isError, lineTimestampMs }.
 * Used to update tool_calls.output + status + durationMs after PostToolUse capture.
 */
interface ToolResultData {
  output: unknown
  isError: boolean
  lineTimestampMs: number | null
}

function extractToolResults(lines: ParseResult['lines']): Map<string, ToolResultData> {
  const results = new Map<string, ToolResultData>()
  for (const line of lines) {
    if (line.type !== 'user') continue
    // Parse line timestamp for durationMs computation
    const rawTs = line.raw['timestamp']
    const lineTimestampMs =
      typeof rawTs === 'string'
        ? (() => {
            const ms = new Date(rawTs).getTime()
            return isNaN(ms) ? null : ms
          })()
        : null

    const msg = line.raw['message']
    if (typeof msg !== 'object' || msg === null) continue
    const content = (msg as Record<string, unknown>)['content']
    if (!Array.isArray(content)) continue
    for (const item of content) {
      if (typeof item !== 'object' || item === null) continue
      const c = item as Record<string, unknown>
      if (c['type'] !== 'tool_result') continue
      const toolUseId = c['tool_use_id']
      if (typeof toolUseId !== 'string') continue

      // is_error: Claude Code sets this boolean on tool_result when the tool errored
      const isError = c['is_error'] === true

      // Serialize content: string | array of content items → truncate at 8000 chars
      const itemContent = c['content']
      let outputVal: unknown
      if (typeof itemContent === 'string') {
        outputVal = itemContent.length > 8000 ? itemContent.slice(0, 8000) : itemContent
      } else if (Array.isArray(itemContent)) {
        // Extract text from content items
        const texts = itemContent
          .filter((ci): ci is Record<string, unknown> => typeof ci === 'object' && ci !== null)
          .map((ci) => (typeof ci['text'] === 'string' ? ci['text'] : JSON.stringify(ci)))
          .join('\n')
        const str = texts || JSON.stringify(itemContent)
        outputVal = str.length > 8000 ? str.slice(0, 8000) : str
      } else {
        // Objects, null, etc. — JSON.stringify and truncate
        const str = JSON.stringify(itemContent)
        outputVal = str.length > 8000 ? str.slice(0, 8000) : str
      }
      results.set(toolUseId, { output: outputVal, isError, lineTimestampMs })
    }
  }
  return results
}

// ─── applyParseResult ────────────────────────────────────────────────────────

/**
 * Apply a ParseResult to the database inside a single SQLite transaction.
 *
 * @param db              Drizzle DB instance
 * @param parseResult     Output from parseIncremental()
 * @param sessionId       Session this file belongs to
 * @param sourceJsonlPath Absolute path to the JSONL file (stored on events rows)
 * @param agentId         Optional subagent ID — merged into event payloads as `_agent_id`
 */
export function applyParseResult(
  db: CcmDb,
  parseResult: ParseResult,
  sessionId: string,
  sourceJsonlPath: string,
  agentId?: string,
): ApplyResult {
  if (parseResult.lines.length === 0 && parseResult.newCursor.parsedLinesCount === 0) {
    // Nothing to write — still upsert the cursor (file size changed, no new lines)
    db.insert(fileCursors)
      .values({
        jsonlPath: sourceJsonlPath,
        byteOffset: parseResult.newCursor.byteOffset,
        lastUuid: parseResult.newCursor.lastUuid,
        parsedLinesCount: parseResult.newCursor.parsedLinesCount,
        lastSeenSize: parseResult.newCursor.lastSeenSize,
        updatedAt: Date.now(),
      })
      .onConflictDoUpdate({
        target: fileCursors.jsonlPath,
        set: {
          byteOffset: parseResult.newCursor.byteOffset,
          lastUuid: parseResult.newCursor.lastUuid,
          parsedLinesCount: parseResult.newCursor.parsedLinesCount,
          lastSeenSize: parseResult.newCursor.lastSeenSize,
          updatedAt: Date.now(),
        },
      })
      .run()
    return { eventsInserted: 0, toolCallsInserted: 0, tasksUpserted: 0, cursorUpdated: true }
  }

  const now = Date.now()
  let eventsInserted = 0
  let toolCallsInserted = 0
  let tasksUpserted = 0

  // T15B-B1: extract cwd from lines for project_path
  const projectPath = extractCwdFromLines(parseResult.lines)
  // T15B-B2: extract tool_results for output capture
  const toolResultMap = extractToolResults(parseResult.lines)
  // T15B-B5: extract agentRole from agent-setting lines
  const agentRole = extractAgentRoleFromLines(parseResult.lines)
  // Sprint 19A: extract real start time from JSONL timestamp + token usage
  const jsonlStartedAt = extractStartedAtFromLines(parseResult.lines)
  const { inputTokens, outputTokens } = extractTokenUsageFromLines(parseResult.lines)
  // Sprint 79 T79-BE-3: extract entrypoint from first user/assistant line
  const entrypoint = extractEntrypointFromLines(parseResult.lines)
  // Sprint 79 T79-BE-1: latest timestamp from this batch (for ended_at stamping)
  const lastTimestamp = extractLastTimestampFromLines(parseResult.lines)

  db.transaction((tx) => {
    // 1. Ensure session row exists (FK prerequisite) + populate project_path + agentRole + real startedAt
    ensureSession(tx as unknown as CcmDb, sessionId, now, projectPath, agentRole, jsonlStartedAt)

    // 2. Route each parsed line → DB inserts
    const allNewTaskIds: string[] = []
    const allNewPlans: ExitPlanModeInsert[] = []
    // Sprint 38B T38B-2: accumulate last gitBranch seen across all lines
    // (last-write-wins so mid-session checkout shows the most recent branch).
    let latestGitBranch: string | null = null

    for (const line of parseResult.lines) {
      try {
        const outcome = routeLine(line, sessionId)
        // Track sessionUpdate's gitBranch (router returns it for any line that
        // carried "gitBranch":"..." in the JSONL payload).
        if (typeof outcome.sessionUpdate?.gitBranch === 'string') {
          latestGitBranch = outcome.sessionUpdate.gitBranch
        }

        // Insert events
        for (const ev of outcome.events) {
          try {
            // Build payload — non-mutating merge of agentId if present
            const payload = agentId
              ? { ...(ev.payload as Record<string, unknown>), _agent_id: agentId }
              : ev.payload

            tx.insert(events)
              .values({
                sessionId: ev.sessionId,
                eventType: ev.eventType,
                payload: payload,
                createdAt: ev.createdAt,
                byteOffset: line.byteOffset,
                sourceJsonlPath,
              })
              .run()
            eventsInserted++
          } catch {
            // Skip individual event insert failures (FK violation, constraint) — don't crash
          }
        }

        // Insert tool_calls
        for (const tc of outcome.toolCalls) {
          try {
            tx.insert(toolCalls)
              .values(tc)
              .onConflictDoNothing() // tool_use_id dedup
              .run()
            toolCallsInserted++
          } catch {
            // Skip
          }
        }

        // T15B-B2: capture tool_result output for user lines (PostToolUse)
        // Sprint 69 T69-1: also sets durationMs + is_error status + output truncation
        // Match tool_results to existing tool_calls by tool_use_id
        if (line.type === 'user' && toolResultMap.size > 0) {
          const msg = line.raw['message']
          if (typeof msg === 'object' && msg !== null) {
            const content = (msg as Record<string, unknown>)['content']
            if (Array.isArray(content)) {
              for (const item of content) {
                if (typeof item !== 'object' || item === null) continue
                const c = item as Record<string, unknown>
                if (c['type'] !== 'tool_result') continue
                const toolUseId = c['tool_use_id']
                if (typeof toolUseId !== 'string') continue
                const resultData = toolResultMap.get(toolUseId)
                if (resultData === undefined) continue
                try {
                  // Sprint 69 T69-1: compute durationMs = tool_result.timestamp - tool_use.createdAt
                  // Two-step (SELECT createdAt, then UPDATE) inside same transaction.
                  // COALESCE: don't overwrite existing durationMs (backfill idempotency).
                  let durationMs: number | null = null
                  if (resultData.lineTimestampMs !== null) {
                    const existing = tx
                      .select({
                        createdAt: toolCalls.createdAt,
                        existingDuration: toolCalls.durationMs,
                      })
                      .from(toolCalls)
                      .where(eq(toolCalls.id, toolUseId))
                      .get()
                    if (existing !== undefined && existing.existingDuration === null) {
                      // Guard: clock skew or out-of-order ingestion → floor at 0
                      durationMs = Math.max(0, resultData.lineTimestampMs - existing.createdAt)
                    }
                  }

                  tx.update(toolCalls)
                    .set({
                      output: resultData.output as unknown,
                      status: resultData.isError ? 'error' : 'success',
                      hookEvent: 'PostToolUse', // T15B-B3: mark as PostToolUse
                      ...(durationMs !== null ? { durationMs } : {}),
                    })
                    .where(eq(toolCalls.id, toolUseId))
                    .run()
                } catch {
                  // Skip — tool_call may not exist yet (ordering edge case)
                }
              }
            }
          }
        }

        // Collect task inserts (TodoWrite)
        if (outcome.tasks.length > 0) {
          for (const task of outcome.tasks) {
            allNewTaskIds.push(task.id)
            try {
              tx.insert(tasks)
                .values(task)
                .onConflictDoUpdate({
                  target: tasks.id,
                  set: {
                    title: task.title,
                    description: task.description,
                    status: task.status,
                    startedAt: task.startedAt,
                    completedAt: task.completedAt,
                  },
                })
                .run()
              tasksUpserted++
            } catch {
              // Skip
            }
          }
        }

        // Collect plan inserts (ExitPlanMode — Sprint 77 T77-BE-5; replaced mcp__ui__present)
        if (outcome.plans.length > 0) {
          for (const plan of outcome.plans) {
            allNewPlans.push(plan)
          }
        }
      } catch {
        // Skip lines that fail routing entirely
      }
    }

    // 3. TodoWrite replace: delete obsolete tasks for this session
    // Any task with id like '<sessionId>:todo:N' NOT in the new set gets deleted
    if (allNewTaskIds.length > 0) {
      try {
        tx.delete(tasks)
          .where(
            sql`${tasks.sessionId} = ${sessionId}
              AND ${tasks.id} LIKE ${sessionId + ':todo:%'}
              AND ${tasks.id} NOT IN (${sql.join(
                allNewTaskIds.map((id) => sql`${id}`),
                sql`, `,
              )})`,
          )
          .run()
      } catch {
        // Non-critical: orphaned task rows at worst
      }
    }

    // 3.5 Sprint 77 T77-BE-5: insert ExitPlanMode plans with monotonic version numbers.
    // Version = MAX(existing version for this session) + sequential index.
    // onConflictDoNothing by id: idempotent re-parse (tool_use_id is globally unique).
    // Note: nextVersion++ still runs when row is skipped by ON CONFLICT — version gaps
    // are acceptable (they're ordinal markers, not dense sequences).
    if (allNewPlans.length > 0) {
      const maxVersionResult = tx
        .select({ maxV: sql<number | null>`MAX(${plans.version})` })
        .from(plans)
        .where(eq(plans.sessionId, sessionId))
        .get()
      let nextVersion = Number(maxVersionResult?.maxV ?? 0) + 1
      for (const plan of allNewPlans) {
        try {
          tx.insert(plans)
            .values({
              id: plan.id,
              sessionId: plan.sessionId,
              content: plan.content,
              planFilePath: plan.planFilePath,
              source: plan.source,
              createdAt: plan.createdAt,
              version: nextVersion,
            })
            .onConflictDoNothing() // id-based dedup
            .run()
          nextVersion++
        } catch {
          // Skip — FK missing or constraint violation
        }
      }
    }

    // 3.6 Sprint 19A: accumulate token usage from this batch into sessions totals.
    // Uses SQL increment (not SET) so incremental parses accumulate correctly.
    // Skips if no tokens found in this batch.
    if (inputTokens > 0 || outputTokens > 0) {
      try {
        tx.update(sessions)
          .set({
            tokenInputTotal: sql`${sessions.tokenInputTotal} + ${inputTokens}`,
            tokenOutputTotal: sql`${sessions.tokenOutputTotal} + ${outputTokens}`,
          })
          .where(eq(sessions.id, sessionId))
          .run()
      } catch {
        // Non-critical — token totals may lag
      }
    }

    // 3.7 Sprint 38B T38B-2: persist latest gitBranch (last-write-wins).
    if (latestGitBranch != null) {
      try {
        tx.update(sessions)
          .set({ gitBranch: latestGitBranch })
          .where(eq(sessions.id, sessionId))
          .run()
      } catch {
        // Non-critical — branch display may lag
      }
    }

    // 3.8 Sprint 79 T79-BE-3: persist entrypoint (first-write-wins — value is stable per session).
    if (entrypoint !== null) {
      try {
        tx.update(sessions)
          .set({ entrypoint: sql`COALESCE(${sessions.entrypoint}, ${entrypoint})` })
          .where(eq(sessions.id, sessionId))
          .run()
      } catch {
        // Non-critical
      }
    }

    // 3.9 Sprint 79 T79-BE-1 + Sprint 90B T90B-BE-1: stamp ended_at + update status.
    // Idle threshold: CCM_ACTIVE_IDLE_MINUTES env var, default 5 minutes.
    // Sprint 90B: also detects session RESUMPTION — when new tool_calls arrive after
    // ended_at was already stamped (user did /resume on an old session). In this case
    // ended_at is cleared and status reset to 'active'.
    if (lastTimestamp !== null) {
      const idleMinutes = parseInt(process.env['CCM_ACTIVE_IDLE_MINUTES'] ?? '5', 10) || 5
      const idleThresholdMs = idleMinutes * 60 * 1000
      const isIdle = now - lastTimestamp >= idleThresholdMs
      try {
        // Read current session state to detect resumption
        const sessRow = tx
          .select({
            tokIn: sessions.tokenInputTotal,
            tokOut: sessions.tokenOutputTotal,
            existingEndedAt: sessions.endedAt,
          })
          .from(sessions)
          .where(eq(sessions.id, sessionId))
          .get()

        const existingEndedAt = sessRow?.existingEndedAt ?? null

        // Sprint 90B T90B-BE-1: RESUMPTION detection.
        // If session has an ended_at AND this batch has activity AFTER that ended_at →
        // user resumed the session. Clear ended_at + mark active.
        if (existingEndedAt !== null && lastTimestamp > existingEndedAt) {
          tx.update(sessions)
            .set({ endedAt: null, status: 'active' })
            .where(eq(sessions.id, sessionId))
            .run()
        } else if (isIdle) {
          // Session has gone idle — determine final status
          // empty = 0 input + 0 output tokens (no productive output)
          const hasOutput = (sessRow?.tokIn ?? 0) > 0 || (sessRow?.tokOut ?? 0) > 0
          const derivedStatus = hasOutput ? 'ended' : 'empty'
          tx.update(sessions)
            .set({
              endedAt: sql`COALESCE(${sessions.endedAt}, ${lastTimestamp})`,
              status: derivedStatus,
            })
            .where(eq(sessions.id, sessionId))
            .run()
        } else {
          // Session still active — ensure status reflects activity
          tx.update(sessions).set({ status: 'active' }).where(eq(sessions.id, sessionId)).run()
        }
      } catch {
        // Non-critical — status/ended_at may lag until next parse
      }
    }

    // 4. Upsert cursor
    tx.insert(fileCursors)
      .values({
        jsonlPath: sourceJsonlPath,
        byteOffset: parseResult.newCursor.byteOffset,
        lastUuid: parseResult.newCursor.lastUuid,
        parsedLinesCount: parseResult.newCursor.parsedLinesCount,
        lastSeenSize: parseResult.newCursor.lastSeenSize,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: fileCursors.jsonlPath,
        set: {
          byteOffset: parseResult.newCursor.byteOffset,
          lastUuid: parseResult.newCursor.lastUuid,
          parsedLinesCount: parseResult.newCursor.parsedLinesCount,
          lastSeenSize: parseResult.newCursor.lastSeenSize,
          updatedAt: now,
        },
      })
      .run()
  })

  return { eventsInserted, toolCallsInserted, tasksUpserted, cursorUpdated: true }
}
