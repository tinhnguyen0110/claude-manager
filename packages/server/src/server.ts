// CCM server entrypoint — Sprint 4 / T20.
//
// Boot validation (in order):
//   1. Resolve / create `~/.ccm/data` and `~/.ccm/data/logs/`.
//   2. Open DB (auto-applies migrations).
//   3. Smoke-test settings IO — read project settings; a parse error is
//      logged as a warning but does NOT block boot.
//   4. Build the logger + Hono app and call `Bun.serve`.

import { mkdirSync, readFileSync, existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createApp } from './app.js'
import { createDb, type CcmDb } from './db/index.js'
import { createLogger, type CcmLogger } from './logging.js'
import { readSettingsJson, resolveSettingsPath, SettingsParseError } from './settings/reader.js'
import { Broadcaster } from './sse/broadcaster.js'
import { SettingsWatcher } from './sse/watcher.js'
import { parseIncremental } from './tracing/parser/jsonl-incremental.js'
import { routeLine } from './tracing/parser/line-router.js'
import { coldStartCatchup } from './tracing/sync/cold-start-catchup.js'
import { startWatcher } from './tracing/watcher/index.js'
import { isNull, eq, sql } from 'drizzle-orm'
import { sessions as sessionsTable, plans as plansTable } from './db/schema.js'
import { extractPlansFromJSONL } from './tracing/plans/extractor.js'
import { computeCost } from './lib/pricing.js'

export interface BootOptions {
  /** TCP port. Defaults to `CCM_PORT` env or `3456`. */
  port?: number
  /** Bind host. Defaults to `CCM_HOST` env or `127.0.0.1` (loopback only). */
  host?: string
  /** Override data dir. Defaults to `~/.ccm/data`. */
  dataDir?: string
  /** Override home (test isolation). */
  home?: string
  /** Skip the settings.json smoke test (used by integration tests). */
  skipSettingsCheck?: boolean
  /** When false, skip serving dashboard dist/ from the backend process. */
  serveDashboard?: boolean
}

export interface BootResult {
  app: ReturnType<typeof createApp>
  db: CcmDb
  logger: CcmLogger
  server: { port: number; host: string }
  shutdown: () => Promise<void>
}

const DEFAULT_PORT = 3456
const DEFAULT_HOST = '127.0.0.1'

export async function boot(opts: BootOptions = {}): Promise<BootResult> {
  const home = opts.home ?? homedir()
  const dataDir = opts.dataDir ?? join(home, '.ccm', 'data')
  mkdirSync(resolve(dataDir, 'logs'), { recursive: true })

  const { logger, logPath, dispose: disposeLogger } = createLogger({ home, dataDir })
  const port = opts.port ?? Number(process.env['CCM_PORT'] ?? DEFAULT_PORT)
  const host = opts.host ?? process.env['CCM_HOST'] ?? DEFAULT_HOST
  const serveDashboard =
    opts.serveDashboard ?? (process.env['CCM_SERVE_DASHBOARD']?.toLowerCase() !== 'false')

  const dbPath = process.env['CCM_DB_PATH'] ?? join(dataDir, 'ccm.db')
  const dbHandle = createDb(dbPath)

  if (!opts.skipSettingsCheck) {
    try {
      await readSettingsJson('project', { home })
    } catch (err) {
      if (err instanceof SettingsParseError) {
        logger.warn(
          { code: err.code, line: err.line, column: err.column, path: err.path },
          'project settings.json is malformed — server still booting; settings endpoints will return 422 until the file is fixed',
        )
      } else {
        logger.warn({ err }, 'project settings smoke check failed (non-fatal)')
      }
    }
  }

  // Cold-start catchup: replay JSONL content missed while server was down.
  // Runs BEFORE HTTP server starts so dashboard gets consistent state on first connect.
  // Note: wired in server.ts (not app.ts) — app.ts is the HTTP factory; boot lifecycle is here.
  const claudeProjectsDir = join(home, '.claude', 'projects')
  try {
    const catchupResult = await coldStartCatchup({
      rootDir: claudeProjectsDir,
      db: dbHandle.db,
      parser: parseIncremental,
      router: routeLine,
      logger,
    })
    logger.info(
      {
        filesScanned: catchupResult.filesScanned,
        filesParsed: catchupResult.filesParsed,
        filesSkipped: catchupResult.filesSkipped,
        totalEventsInserted: catchupResult.totalEventsInserted,
        durationMs: catchupResult.durationMs,
        errorCount: catchupResult.errors.length,
      },
      'cold-start catchup complete',
    )
  } catch (err) {
    // Non-fatal: server still starts, watcher handles live events
    logger.error({ err }, 'cold-start catchup failed — server still starting')
  }

  // T16-debt-2: backfill sessions.agent_role for rows added before Sprint 15B-B5 migration.
  // One-pass at boot: read first 20 lines of each session's JSONL to extract agentSetting.
  // Non-fatal — server boots even if backfill fails.
  try {
    const nullRoleSessions = dbHandle.db
      .select({ id: sessionsTable.id })
      .from(sessionsTable)
      .where(isNull(sessionsTable.agentRole))
      .all()
    let backfilled = 0
    for (const { id } of nullRoleSessions) {
      const jsonlPath = join(claudeProjectsDir, `${id}.jsonl`)
      if (!existsSync(jsonlPath)) continue
      try {
        const lines = readFileSync(jsonlPath, 'utf-8').split('\n').slice(0, 20).filter(Boolean)
        for (const line of lines) {
          try {
            const d = JSON.parse(line) as Record<string, unknown>
            if (d['type'] === 'agent-setting' && typeof d['agentSetting'] === 'string') {
              dbHandle.db
                .update(sessionsTable)
                .set({ agentRole: d['agentSetting'] as string })
                .where(sql`${sessionsTable.id} = ${id} AND ${sessionsTable.agentRole} IS NULL`)
                .run()
              backfilled++
              break
            }
          } catch {
            /* skip malformed line */
          }
        }
      } catch {
        /* skip unreadable file */
      }
    }
    if (backfilled > 0) {
      logger.info({ backfilled, total: nullRoleSessions.length }, 'agent_role backfill complete')
    }
  } catch (err) {
    logger.warn({ err }, 'agent_role backfill failed — non-fatal')
  }

  // T18-debt-arch: architect/orchestrator role heuristic for sessions still NULL
  // after T16-debt-2 explicit-tag pass. Architect sessions don't emit
  // `agent-setting` JSONL events — they spawn from outside the agent system.
  // Heuristic: any session with TaskCreate/TeamCreate/SendMessage/ScheduleWakeup/
  // TaskUpdate tool_calls is an orchestrator (those tools are orchestrator-only).
  // Codified Sprint 18 (architect dogfood: own session showed agent_role=NULL
  // despite 368 TaskCreate+SendMessage+ScheduleWakeup calls).
  try {
    const candidateRows = dbHandle.db
      .select({ id: sessionsTable.id })
      .from(sessionsTable)
      .where(
        sql`${sessionsTable.agentRole} IS NULL AND ${sessionsTable.id} IN (
        SELECT DISTINCT session_id FROM tool_calls
         WHERE tool_name IN ('TaskCreate','TeamCreate','SendMessage','ScheduleWakeup','TaskUpdate')
      )`,
      )
      .all()
    if (candidateRows.length > 0) {
      dbHandle.db.run(sql`
        UPDATE sessions
           SET agent_role = 'architect'
         WHERE agent_role IS NULL
           AND id IN (
             SELECT DISTINCT session_id
               FROM tool_calls
              WHERE tool_name IN ('TaskCreate','TeamCreate','SendMessage','ScheduleWakeup','TaskUpdate')
           )
      `)
      logger.info({ count: candidateRows.length }, 'architect heuristic backfill applied')
    }
  } catch (err) {
    logger.warn({ err }, 'architect heuristic backfill failed — non-fatal')
  }

  // T17-debt-1: backfill sessions.project_path for sessions that pre-date the
  // T15B-B1 cwd extraction fix. Root cause: 1775/1779 sessions had NULL project_path,
  // causing GET /api/projects/tasks to return empty for any cwd.
  //
  // Strategy: build a one-pass index (sessionId → jsonlPath) from all
  // ~/.claude/projects/<encoded>/<sessionId>.jsonl files, then read the first
  // line of each NULL-projectPath session's JSONL to extract the `cwd` field.
  // Non-fatal — server boots even if backfill fails. Max ~5s for 1775 sessions.
  try {
    const nullPathSessions = dbHandle.db
      .select({ id: sessionsTable.id })
      .from(sessionsTable)
      .where(isNull(sessionsTable.projectPath))
      .all()

    if (nullPathSessions.length > 0) {
      // Build sessionId → jsonlPath index in one filesystem scan
      const sessionIndex = new Map<string, string>()
      try {
        for (const subdir of readdirSync(claudeProjectsDir, { withFileTypes: true })) {
          if (!subdir.isDirectory()) continue
          const subdirPath = join(claudeProjectsDir, subdir.name)
          try {
            for (const file of readdirSync(subdirPath, { withFileTypes: true })) {
              if (!file.isFile() || !file.name.endsWith('.jsonl')) continue
              const sessionId = file.name.slice(0, -6) // strip '.jsonl'
              sessionIndex.set(sessionId, join(subdirPath, file.name))
            }
          } catch {
            /* skip unreadable subdir */
          }
        }
      } catch {
        /* claudeProjectsDir may not exist — skip */
      }

      let pathBackfilled = 0
      for (const { id } of nullPathSessions) {
        const jsonlPath = sessionIndex.get(id)
        if (!jsonlPath) continue
        try {
          // Scan first 20 lines — some sessions open with queue-operation lines
          // that lack cwd; the actual cwd appears on the first user/assistant/system line.
          const lines = readFileSync(jsonlPath, 'utf-8').split('\n').slice(0, 20).filter(Boolean)
          for (const line of lines) {
            try {
              const d = JSON.parse(line) as Record<string, unknown>
              const cwd = d['cwd']
              if (typeof cwd === 'string' && cwd.length > 0) {
                dbHandle.db
                  .update(sessionsTable)
                  .set({ projectPath: cwd })
                  .where(sql`${sessionsTable.id} = ${id} AND ${sessionsTable.projectPath} IS NULL`)
                  .run()
                pathBackfilled++
                break // found cwd — move on to next session
              }
            } catch {
              /* skip malformed line */
            }
          }
        } catch {
          /* skip unreadable JSONL */
        }
      }
      if (pathBackfilled > 0) {
        logger.info(
          { backfilled: pathBackfilled, total: nullPathSessions.length },
          'T17-debt-1: project_path backfill complete',
        )
      }
    }
  } catch (err) {
    logger.error({ err }, 'project_path backfill failed — non-fatal')
  }

  // T18-1: backfill sessions.transcript_path + plans table from JSONL transcripts.
  //
  // For every session with NULL transcript_path:
  //   1. Find its JSONL file via the filesystem index (already built above if T17-debt-1 ran).
  //   2. Set transcript_path on the session row.
  //   3. Parse the JSONL for mcp__ui__present plan blocks → INSERT into plans (idempotent via id PK).
  //
  // Non-fatal — server boots even if backfill fails. Idempotent: plan inserts use
  // onConflictDoNothing (tool_use_id as PK), so re-running adds no duplicates.
  try {
    const nullTranscriptSessions = dbHandle.db
      .select({ id: sessionsTable.id })
      .from(sessionsTable)
      .where(isNull(sessionsTable.transcriptPath))
      .all()

    if (nullTranscriptSessions.length > 0) {
      // Build sessionId → jsonlPath index (same one-pass scan as T17-debt-1)
      const transcriptIndex = new Map<string, string>()
      try {
        for (const subdir of readdirSync(claudeProjectsDir, { withFileTypes: true })) {
          if (!subdir.isDirectory()) continue
          const subdirPath = join(claudeProjectsDir, subdir.name)
          try {
            for (const file of readdirSync(subdirPath, { withFileTypes: true })) {
              if (!file.isFile() || !file.name.endsWith('.jsonl')) continue
              const sessionId = file.name.slice(0, -6) // strip '.jsonl'
              transcriptIndex.set(sessionId, join(subdirPath, file.name))
            }
          } catch {
            /* skip unreadable subdir */
          }
        }
      } catch {
        /* claudeProjectsDir may not exist */
      }

      let transcriptBackfilled = 0
      let plansInserted = 0
      for (const { id } of nullTranscriptSessions) {
        const jsonlPath = transcriptIndex.get(id)
        if (!jsonlPath) continue
        try {
          // 1. Set transcript_path (idempotent: WHERE IS NULL guard)
          dbHandle.db
            .update(sessionsTable)
            .set({ transcriptPath: jsonlPath })
            .where(sql`${sessionsTable.id} = ${id} AND ${sessionsTable.transcriptPath} IS NULL`)
            .run()
          transcriptBackfilled++

          // 2. Extract mcp__ui__present plan blocks and insert
          const existingMaxV = dbHandle.db
            .select({ maxV: sql<number | null>`MAX(${plansTable.version})` })
            .from(plansTable)
            .where(eq(plansTable.sessionId, id))
            .get()
          const startingVersion = Number(existingMaxV?.maxV ?? 0) + 1
          const extracted = extractPlansFromJSONL(jsonlPath, id, startingVersion)
          for (const plan of extracted) {
            try {
              dbHandle.db
                .insert(plansTable)
                .values(plan)
                .onConflictDoNothing() // tool_use_id PK — idempotent
                .run()
              plansInserted++
            } catch {
              /* skip constraint violation */
            }
          }
        } catch {
          /* skip unreadable or malformed JSONL */
        }
      }
      if (transcriptBackfilled > 0 || plansInserted > 0) {
        logger.info(
          { transcriptBackfilled, plansInserted, total: nullTranscriptSessions.length },
          'T18-1: transcript_path + plans backfill complete',
        )
      }
    }
  } catch (err) {
    logger.error({ err }, 'T18-1: transcript_path/plans backfill failed — non-fatal')
  }

  // Sprint 38B T38B-4: backfill sessions.git_branch from JSONL gitBranch field.
  // Reads first ~50 lines of each transcript to find the first observed branch.
  // (Most sessions stay on one branch — first hit is canonical. Mid-session
  // checkouts are rare and the live tracer keeps it fresh anyway.)
  // Non-fatal — server boots even if backfill fails.
  try {
    const nullBranchSessions = dbHandle.db
      .select({ id: sessionsTable.id, transcriptPath: sessionsTable.transcriptPath })
      .from(sessionsTable)
      .where(
        sql`${sessionsTable.gitBranch} IS NULL AND ${sessionsTable.transcriptPath} IS NOT NULL`,
      )
      .all()

    if (nullBranchSessions.length > 0) {
      logger.info({ count: nullBranchSessions.length }, 'T38B-4: branch backfill starting')
      let branchBackfilled = 0
      for (const { id, transcriptPath } of nullBranchSessions) {
        if (!transcriptPath) continue
        try {
          // Read first 50 lines — gitBranch typically appears on every user/assistant line
          const file = readFileSync(transcriptPath, 'utf-8')
          const lines = file.split('\n').slice(0, 50)
          let branch: string | null = null
          for (const lineRaw of lines) {
            if (!lineRaw) continue
            const m = lineRaw.match(/"gitBranch":"([^"]*)"/)
            if (m && m[1]) {
              branch = m[1]
              break
            }
          }
          if (branch != null) {
            dbHandle.db
              .update(sessionsTable)
              .set({ gitBranch: branch })
              .where(eq(sessionsTable.id, id))
              .run()
            branchBackfilled++
          }
        } catch {
          /* skip unreadable or malformed JSONL */
        }
      }
      if (branchBackfilled > 0) {
        logger.info(
          { branchBackfilled, total: nullBranchSessions.length },
          'T38B-4: gitBranch backfill complete',
        )
      }
    }
  } catch (err) {
    logger.error({ err }, 'T38B-4: gitBranch backfill failed — non-fatal')
  }

  // Sprint 35E: eager extractor pass populates `references` table from all
  // entities (agents/skills/mcp/plugins/status-line/rules). Required because
  // Sprint 35 schema-MVP shipped lazy-on-write semantics — extractors only
  // fire on entity edit. For users who installed entities BEFORE Sprint 35,
  // table was empty until Sprint 35E runs this on every boot.
  // Idempotent (replaceRefsForEntity is delete+insert). Non-fatal.
  try {
    const { backfillReferences } = await import('./references/backfill.js')
    const result = await backfillReferences(dbHandle.db, { home }, logger)
    if (result.totalRefs > 0 || result.agents + result.skills + result.mcps + result.plugins > 0) {
      logger.info(result, 'T35E: reference graph backfill complete')
    }
  } catch (err) {
    logger.error({ err }, 'T35E: reference backfill failed — non-fatal')
  }

  // Sprint 19A: backfill sessions.started_at + token totals from JSONL transcripts.
  // Root cause: all sessions ingested during cold-start had started_at = Date.now() (ingestion
  // time, not real session start). Real start times are in JSONL line timestamps.
  // Token totals (tokenInputTotal/tokenOutputTotal) are 0 because extractor didn't read usage.
  //
  // Strategy: scan all sessions with transcript_path set (T18-1 populated this).
  // For each, read first/all lines from JSONL to extract: earliest timestamp + sum of usage.
  // Update started_at to MIN(current, jsonlTimestamp) and add token totals.
  // Non-fatal + idempotent (MIN() never worsens started_at; token totals are SET not added here).
  try {
    const sessionRows = dbHandle.db
      .select({
        id: sessionsTable.id,
        transcriptPath: sessionsTable.transcriptPath,
        startedAt: sessionsTable.startedAt,
        tokenInputTotal: sessionsTable.tokenInputTotal,
      })
      .from(sessionsTable)
      .where(sql`${sessionsTable.transcriptPath} IS NOT NULL`)
      .all()

    let startedAtFixed = 0
    let tokenBackfilled = 0

    for (const row of sessionRows) {
      const jsonlPath = row.transcriptPath!
      if (!existsSync(jsonlPath)) continue
      try {
        const content = readFileSync(jsonlPath, 'utf-8')
        const lines = content.split('\n').filter(Boolean)

        let earliestTs: number | null = null
        let totalInputTokens = 0
        let totalOutputTokens = 0

        for (const line of lines) {
          try {
            const d = JSON.parse(line) as Record<string, unknown>
            // Extract timestamp for started_at
            if (typeof d['timestamp'] === 'string') {
              const ms = new Date(d['timestamp'] as string).getTime()
              if (!isNaN(ms) && (earliestTs === null || ms < earliestTs)) {
                earliestTs = ms
              }
            }
            // Extract token usage from assistant lines
            if (d['type'] === 'assistant') {
              const msg = d['message']
              if (typeof msg === 'object' && msg !== null) {
                const usage = (msg as Record<string, unknown>)['usage']
                if (typeof usage === 'object' && usage !== null) {
                  const u = usage as Record<string, unknown>
                  if (typeof u['input_tokens'] === 'number') totalInputTokens += u['input_tokens']
                  if (typeof u['output_tokens'] === 'number')
                    totalOutputTokens += u['output_tokens']
                  // cache_creation_input_tokens = new tokens cached (one-time) → include
                  if (typeof u['cache_creation_input_tokens'] === 'number')
                    totalInputTokens += u['cache_creation_input_tokens']
                  // cache_read_input_tokens = reused per turn → EXCLUDE (would inflate N×)
                }
              }
            }
          } catch {
            /* skip malformed line */
          }
        }

        // Update started_at if JSONL timestamp is earlier than current
        if (earliestTs !== null && earliestTs < row.startedAt) {
          dbHandle.db
            .update(sessionsTable)
            .set({ startedAt: earliestTs })
            .where(eq(sessionsTable.id, row.id))
            .run()
          startedAtFixed++
        }

        // Update token totals if session has 0 (initial cold-start state)
        // Only SET (not add) here to avoid double-counting on repeated boots
        if ((row.tokenInputTotal ?? 0) === 0 && (totalInputTokens > 0 || totalOutputTokens > 0)) {
          dbHandle.db
            .update(sessionsTable)
            .set({
              tokenInputTotal: totalInputTokens,
              tokenOutputTotal: totalOutputTokens,
            })
            .where(eq(sessionsTable.id, row.id))
            .run()
          tokenBackfilled++
        }
      } catch {
        /* skip unreadable JSONL */
      }
    }

    if (startedAtFixed > 0 || tokenBackfilled > 0) {
      logger.info(
        { startedAtFixed, tokenBackfilled, total: sessionRows.length },
        'Sprint 19A: started_at + token backfill complete',
      )
    }
  } catch (err) {
    logger.error({ err }, 'Sprint 19A: started_at/token backfill failed — non-fatal')
  }

  // Sprint 24C T24C-2: backfill cost_estimate for sessions that have token data
  // but cost=0 (pre-24C sessions). Uses ANTHROPIC_MODEL env or sonnet fallback.
  try {
    const model = process.env['ANTHROPIC_MODEL'] ?? 'claude-sonnet-4-6'
    const candidates = dbHandle.db
      .select({
        id: sessionsTable.id,
        tokensIn: sessionsTable.tokenInputTotal,
        tokensOut: sessionsTable.tokenOutputTotal,
      })
      .from(sessionsTable)
      .where(sql`${sessionsTable.costEstimate} = 0 AND ${sessionsTable.tokenInputTotal} > 0`)
      .all()
    let costBackfilled = 0
    for (const c of candidates) {
      const cost = computeCost({ tokensIn: c.tokensIn, tokensOut: c.tokensOut, model })
      if (cost > 0) {
        dbHandle.db
          .update(sessionsTable)
          .set({ costEstimate: cost })
          .where(eq(sessionsTable.id, c.id))
          .run()
        costBackfilled++
      }
    }
    if (costBackfilled > 0) {
      logger.info({ count: costBackfilled }, 'Sprint 24C: cost backfill applied')
    }
  } catch (err) {
    logger.warn({ err }, 'cost backfill failed — non-fatal')
  }

  const broadcaster = new Broadcaster()
  // Resolve the bearer token the dashboard fetches at boot via
  // GET /api/_internal/auth-token. Resolution order:
  //   1. CCM_DASHBOARD_TOKEN env (test override)
  //   2. ~/.ccm/data/auth-token written by `ccm init` (real install)
  //   3. fixed fallback so a user who skipped `ccm init` still has a working
  //      dashboard on a fresh boot (v1 middleware accepts any non-empty bearer).
  // v1 server is loopback-only, so any local process can already read the
  // on-disk token; exposing via HTTP doesn't widen the trust boundary.
  // Sprint 13 replaces this with rotating tokens + proper auth.
  let internalAuthToken: string
  if (process.env['CCM_DASHBOARD_TOKEN']) {
    internalAuthToken = process.env['CCM_DASHBOARD_TOKEN']
  } else {
    try {
      internalAuthToken = readFileSync(join(dataDir, 'auth-token'), 'utf8').trim()
      if (internalAuthToken.length === 0) internalAuthToken = 'ccm-loopback-v1'
    } catch {
      internalAuthToken = 'ccm-loopback-v1'
    }
  }
  // Sprint 89 T89-BE-3: watcher health fn — closure captures the handle container
  // so it resolves the live value at call time (handle is null until startWatcher resolves).
  const watcherRef: { handle: Awaited<ReturnType<typeof startWatcher>> | null } = { handle: null }
  const app = createApp({
    db: dbHandle.db,
    logger,
    broadcaster,
    bootTimeMs: Date.now(),
    serveDashboard,
    internalAuthToken,
    watcherHealthFn: () =>
      watcherRef.handle?.health() ?? {
        lastParseAt: null,
        watchedDirsCount: 0,
        cursorsCount: 0,
        isStale: false,
      },
  })

  // File watcher for both global + project settings.json. Each watch is
  // tolerant of missing files — the watcher logs a warning and skips.
  const settingsWatcher = new SettingsWatcher(broadcaster, {
    globalPath: resolveSettingsPath('global', { home }),
    projectPath: resolveSettingsPath('project', { cwd: process.cwd() }),
    logger,
  })
  settingsWatcher.start()

  // Sprint 15B T15B-B6 LAG FIX: start JSONL tracing watcher for live updates.
  // Root cause of 22-min lag: startWatcher was never wired into boot sequence.
  // Cold-start catches historical data; this watcher handles incremental changes.
  const jsonlProjectsDir = join(home, '.claude', 'projects')
  let tracingWatcherHandle: Awaited<ReturnType<typeof startWatcher>> | null = null
  startWatcher({
    rootDir: jsonlProjectsDir,
    db: dbHandle.db,
    parser: parseIncremental,
    router: routeLine,
    broadcaster,
    logger,
  })
    .then((handle) => {
      tracingWatcherHandle = handle
      watcherRef.handle = handle // Sprint 89: expose health fn to app
      logger.info({ rootDir: jsonlProjectsDir }, 'tracing watcher started (live JSONL ingestion)')
    })
    .catch((err) => {
      logger.error({ err }, 'tracing watcher failed to start — live ingestion disabled')
    })

  logger.info(
    {
      event: 'boot',
      port,
      host,
      dbPath,
      dataDir,
      logPath,
      pid: process.pid,
      bunVersion: process.versions['bun'] ?? null,
      checks: ['data_dir', 'db_migrations', 'settings_io', 'broadcaster', 'watcher'],
    },
    'ccm server starting',
  )

  return {
    app,
    db: dbHandle.db,
    logger,
    server: { port, host },
    shutdown: async () => {
      try {
        settingsWatcher.stop()
      } catch {
        /* idempotent */
      }
      try {
        if (tracingWatcherHandle) await tracingWatcherHandle.close()
      } catch {
        /* idempotent */
      }
      try {
        broadcaster.closeAll()
      } catch {
        /* idempotent */
      }
      try {
        dbHandle.close()
      } catch {
        /* ignore — already closed */
      }
      disposeLogger()
    },
  }
}

// Bun entry point. Skipped under the test runner.
if (import.meta.main && process.env['NODE_ENV'] !== 'test') {
  const result = await boot()
  // eslint-disable-next-line no-console
  console.log(`[@ccm/server] listening on http://${result.server.host}:${result.server.port}`)
  Bun.serve({
    port: result.server.port,
    hostname: result.server.host,
    fetch: result.app.fetch,
  })
  result.logger.info(
    { event: 'listen', port: result.server.port, host: result.server.host },
    'ccm server listening',
  )

  // Graceful shutdown — close watcher, broadcaster, DB, logger.
  const onSignal = async (signal: string) => {
    result.logger.info({ signal }, 'shutdown signal received')
    await result.shutdown()
    process.exit(0)
  }
  process.on('SIGINT', () => void onSignal('SIGINT'))
  process.on('SIGTERM', () => void onSignal('SIGTERM'))
}
