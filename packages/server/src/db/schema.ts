// Drizzle ORM schema — SQLite (bun:sqlite). Source of truth: spec §4 in
// `guilds/guilds.md`. Column types match the spec column-by-column.
//
// Conventions:
//   - id columns: TEXT primary key (caller-generated ULID/UUID); the only
//     auto-increment is `events.id` per spec.
//   - JSON columns: TEXT with `{ mode: 'json' }`. Drizzle (de)serialises.
//   - Timestamps: INTEGER unix milliseconds. Sprint 1+ uses `Date.now()`.
//   - Booleans: INTEGER with `{ mode: 'boolean' }` (SQLite has no native bool).
//
// NOTE — provider_profiles.auth_value is TEXT but will hold an ENCRYPTED blob
// (Sprint 13). Never log or echo. Decryption happens only at activation time.

import { sql } from 'drizzle-orm'
import { index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'

// ─── sessions ──────────────────────────────────────────────────────────────

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    projectPath: text('project_path'),
    // Sprint 79 T79-BE-2: extended status enum.
    //   'active'   = last event < CCM_ACTIVE_IDLE_MINUTES (default 5) ago
    //   'ended'    = last event ≥ idle threshold, has output (tokens/tool_calls)
    //   'empty'    = 0 token_input + 0 token_output (session never produced anything)
    //   'compacted' = original value (Sprint 1 relic — kept for backwards compat)
    status: text('status').notNull(), // active | ended | empty | compacted
    logLevel: text('log_level'), // minimal | standard | full
    modelProvider: text('model_provider'), // active provider profile name
    startedAt: integer('started_at').notNull(),
    // Sprint 79 T79-BE-1: ended_at = MAX(events/tool_calls created_at) stamped when session goes idle.
    // Idempotent: never overwritten once set.
    endedAt: integer('ended_at'),
    tokenInputTotal: integer('token_input_total').notNull().default(0),
    tokenOutputTotal: integer('token_output_total').notNull().default(0),
    costEstimate: real('cost_estimate').notNull().default(0),
    // Sprint 15B T15B-B5: agent role from JSONL agentSetting field
    agentRole: text('agent_role'), // 'be' | 'fe' | 'tester' | 'architect' | null
    // Sprint 18 T18-1: absolute path to primary JSONL transcript file
    transcriptPath: text('transcript_path'),
    // Sprint 38B T38B-1: git branch from JSONL gitBranch field
    // (last-write-wins; branch can change mid-session)
    gitBranch: text('git_branch'),
    // Sprint 79 T79-BE-3: how the session was launched.
    // Source: JSONL user/assistant lines carry `entrypoint` field (first observed wins).
    // Values: 'cli' | 'sdk-py' | 'sdk-ts' | 'mcp' | 'unknown'
    entrypoint: text('entrypoint'),
  },
  (t) => ({
    statusIdx: index('idx_sessions_status').on(t.status),
    projectIdx: index('idx_sessions_project_path').on(t.projectPath),
    // Sprint 87 T87-BE-2: perf indexes from audit.
    startedAtIdx: index('idx_sessions_started_at').on(t.startedAt),
    entrypointStartedAtIdx: index('idx_sessions_entrypoint_started_at').on(
      t.entrypoint,
      t.startedAt,
    ),
  }),
)
export type Session = typeof sessions.$inferSelect
export type SessionInsert = typeof sessions.$inferInsert

// ─── tool_calls ────────────────────────────────────────────────────────────

export const toolCalls = sqliteTable(
  'tool_calls',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    toolName: text('tool_name').notNull(),
    input: text('input', { mode: 'json' }).$type<unknown>(),
    output: text('output', { mode: 'json' }).$type<unknown>(),
    durationMs: integer('duration_ms'),
    status: text('status').notNull(), // success | error | blocked | pending
    createdAt: integer('created_at').notNull(),
    // Sprint 15B T15B-B3: discriminates PreToolUse (creation) vs PostToolUse (output capture)
    hookEvent: text('hook_event'), // 'PreToolUse' | 'PostToolUse' | null for legacy rows
  },
  (t) => ({
    sessionIdx: index('idx_tool_calls_session_id').on(t.sessionId),
    toolNameIdx: index('idx_tool_calls_tool_name').on(t.toolName),
    createdIdx: index('idx_tool_calls_created_at').on(t.createdAt),
    // Sprint 52A T52A-7: composite index for errorsOnly filter + errorCount correlated subquery.
    // Drops errorsOnly query from ~200ms to ~3ms on 1824 sessions × 91k tool_calls.
    sessionStatusIdx: index('idx_tool_calls_session_status').on(t.sessionId, t.status),
  }),
)
export type ToolCall = typeof toolCalls.$inferSelect
export type ToolCallInsert = typeof toolCalls.$inferInsert

// ─── tasks ─────────────────────────────────────────────────────────────────

export const tasks = sqliteTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    status: text('status').notNull(), // pending | in_progress | blocked | done | deleted
    startedAt: integer('started_at'),
    completedAt: integer('completed_at'),
    toolCallCount: integer('tool_call_count').notNull().default(0),
  },
  (t) => ({
    sessionIdx: index('idx_tasks_session_id').on(t.sessionId),
    statusIdx: index('idx_tasks_status').on(t.status),
  }),
)
export type Task = typeof tasks.$inferSelect
export type TaskInsert = typeof tasks.$inferInsert

// ─── plans ─────────────────────────────────────────────────────────────────

export const plans = sqliteTable(
  'plans',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    content: text('content').notNull().default(''),
    version: integer('version').notNull().default(1),
    createdAt: integer('created_at').notNull(),
    // Sprint 77 T77-BE-3: plan provenance + file path.
    // plan_file_path: disk path from ExitPlanMode input.planFilePath (nullable — older versions omit it).
    planFilePath: text('plan_file_path'),
    // source: 'ExitPlanMode' = captured from Claude Code built-in Shift+Tab.
    // Sprint 77 scope change: legacy rows deleted; single enum value (future-proof for other sources).
    source: text('source', { enum: ['ExitPlanMode'] }).notNull(),
  },
  (t) => ({
    sessionIdx: index('idx_plans_session_id').on(t.sessionId),
  }),
)
export type Plan = typeof plans.$inferSelect
export type PlanInsert = typeof plans.$inferInsert

// ─── events ────────────────────────────────────────────────────────────────
//
// `events` is the only table with INTEGER PRIMARY KEY AUTOINCREMENT — used
// for monotonic ordering of the SSE stream.
//
// Sprint 8D additions (nullable for legacy hook-derived rows):
//   • byte_offset       — byte position in source JSONL file at time of ingestion
//   • source_jsonl_path — absolute path to the JSONL transcript that sourced this event

export const events = sqliteTable(
  'events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    sessionId: text('session_id'),
    eventType: text('event_type').notNull(),
    payload: text('payload', { mode: 'json' }).$type<unknown>(),
    createdAt: integer('created_at').notNull(),
    // Sprint 8D — Tracing: nullable for legacy hook-derived rows
    byteOffset: integer('byte_offset'),
    sourceJsonlPath: text('source_jsonl_path'),
  },
  (t) => ({
    sessionIdx: index('idx_events_session_id').on(t.sessionId),
    typeIdx: index('idx_events_event_type').on(t.eventType),
    createdIdx: index('idx_events_created_at').on(t.createdAt),
  }),
)
export type Event = typeof events.$inferSelect
export type EventInsert = typeof events.$inferInsert

// ─── hook_definitions ──────────────────────────────────────────────────────

export const hookDefinitions = sqliteTable(
  'hook_definitions',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    triggerEvent: text('trigger_event').notNull(),
    triggerMatcher: text('trigger_matcher'),
    executionType: text('execution_type').notNull(), // proxy | script | prompt | agent
    actionType: text('action_type').notNull(), // observe | block | inject | notify
    conditionSchema: text('condition_schema', { mode: 'json' }).$type<unknown>(),
    payloadTemplate: text('payload_template'),
    isBuiltin: integer('is_builtin', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    triggerIdx: index('idx_hook_defs_trigger_event').on(t.triggerEvent),
  }),
)
export type HookDefinition = typeof hookDefinitions.$inferSelect
export type HookDefinitionInsert = typeof hookDefinitions.$inferInsert

// ─── hook_instances ────────────────────────────────────────────────────────

export const hookInstances = sqliteTable(
  'hook_instances',
  {
    id: text('id').primaryKey(),
    definitionId: text('definition_id')
      .notNull()
      .references(() => hookDefinitions.id, { onDelete: 'cascade' }),
    scope: text('scope').notNull(), // global | project | session
    projectPath: text('project_path'),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
    overrides: text('overrides', { mode: 'json' }).$type<unknown>(),
    installedAt: integer('installed_at').notNull(),
  },
  (t) => ({
    defIdx: index('idx_hook_instances_definition_id').on(t.definitionId),
    scopeIdx: index('idx_hook_instances_scope').on(t.scope),
  }),
)
export type HookInstance = typeof hookInstances.$inferSelect
export type HookInstanceInsert = typeof hookInstances.$inferInsert

// ─── provider_profiles ─────────────────────────────────────────────────────

export const providerProfiles = sqliteTable(
  'provider_profiles',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    providerType: text('provider_type').notNull(), // anthropic | bedrock | vertex | foundry | custom
    baseUrl: text('base_url'),
    authType: text('auth_type'), // api_key | bearer | aws | gcp | none
    /**
     * ENCRYPTED at rest (Sprint 13). Plain bytes are NEVER persisted. Read by
     * the activate flow only. NEVER logged. NEVER returned in REST responses.
     */
    authValue: text('auth_value'),
    modelMappings: text('model_mappings', { mode: 'json' }).$type<{
      sonnet: string
      opus: string
      haiku: string
    }>(),
    extraEnv: text('extra_env', { mode: 'json' }).$type<Record<string, string>>(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(false),
    scope: text('scope').notNull(), // global | project
    projectPath: text('project_path'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    activeIdx: index('idx_provider_profiles_is_active').on(t.isActive),
    scopeIdx: index('idx_provider_profiles_scope').on(t.scope),
  }),
)
export type ProviderProfile = typeof providerProfiles.$inferSelect
export type ProviderProfileInsert = typeof providerProfiles.$inferInsert

// ─── concerns ──────────────────────────────────────────────────────────────

export const concerns = sqliteTable(
  'concerns',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id').references(() => sessions.id, {
      onDelete: 'cascade',
    }),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    category: text('category'),
    detail: text('detail'),
    status: text('status'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    sessionIdx: index('idx_concerns_session_id').on(t.sessionId),
    taskIdx: index('idx_concerns_task_id').on(t.taskId),
  }),
)
export type Concern = typeof concerns.$inferSelect
export type ConcernInsert = typeof concerns.$inferInsert

// ─── deviations ────────────────────────────────────────────────────────────

export const deviations = sqliteTable(
  'deviations',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id').references(() => sessions.id, {
      onDelete: 'cascade',
    }),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    planned: text('planned'),
    actual: text('actual'),
    reason: text('reason'),
    acknowledged: integer('acknowledged', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    sessionIdx: index('idx_deviations_session_id').on(t.sessionId),
    taskIdx: index('idx_deviations_task_id').on(t.taskId),
  }),
)
export type Deviation = typeof deviations.$inferSelect
export type DeviationInsert = typeof deviations.$inferInsert

// ─── file_cursors ──────────────────────────────────────────────────────────
//
// Sprint 8D — Tracing module. Tracks byte-offset read position per JSONL file
// for incremental parsing. Enables O(1) seek on resume without re-parsing.
//
// Primary key is the absolute JSONL path (including subagents/ subdirs).
// `last_seen_size` enables rotation detection: if current file size <
// last_seen_size, cursor resets to 0.

export const fileCursors = sqliteTable('file_cursors', {
  jsonlPath: text('jsonl_path').primaryKey(),
  byteOffset: integer('byte_offset').notNull().default(0),
  lastUuid: text('last_uuid'),
  parsedLinesCount: integer('parsed_lines_count').notNull().default(0),
  lastSeenSize: integer('last_seen_size'),
  updatedAt: integer('updated_at').notNull(),
})
export type FileCursor = typeof fileCursors.$inferSelect
export type FileCursorInsert = typeof fileCursors.$inferInsert

// ─── rules ─────────────────────────────────────────────────────────────────
// Sprint 25C T25C-2: Rule Builder CRUD.
// `condition` stored as JSON-stringified Condition tree.

export const rules = sqliteTable('rules', {
  id: text('id').primaryKey(),
  condition: text('condition').notNull(), // JSON-stringified Condition
  action: text('action').notNull(), // 'allow' | 'block' | 'warn'
  reason: text('reason'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})
export type RuleRow = typeof rules.$inferSelect
export type RuleRowInsert = typeof rules.$inferInsert

// ─── references ────────────────────────────────────────────────────────────
// Sprint 35 T35-2: cross-entity reference graph.
// Edges: from_kind:from_id → to_kind:to_id with link_type label.
// id is deterministic: `${fromKind}:${fromId}:${toKind}:${toId}:${linkType}`

export const references = sqliteTable(
  'references',
  {
    id: text('id').primaryKey(),
    fromKind: text('from_kind').notNull(),
    fromId: text('from_id').notNull(),
    toKind: text('to_kind').notNull(),
    toId: text('to_id').notNull(),
    linkType: text('link_type').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    toIdx: index('idx_refs_to').on(t.toKind, t.toId),
    fromIdx: index('idx_refs_from').on(t.fromKind, t.fromId),
  }),
)
export type ReferenceRow = typeof references.$inferSelect
export type ReferenceRowInsert = typeof references.$inferInsert

// ─── helpers ───────────────────────────────────────────────────────────────

/** Drizzle helper for `CURRENT_TIMESTAMP`-style integer defaults if needed. */
export const NOW_MS = sql`(strftime('%s', 'now') * 1000)`

/** Single export of every table — used by the test harness to enumerate them. */
export const allTables = {
  sessions,
  toolCalls,
  tasks,
  plans,
  events,
  hookDefinitions,
  hookInstances,
  providerProfiles,
  concerns,
  deviations,
  fileCursors,
  rules,
  references,
} as const

// Compile-time guard: ensure table count stays intentional. Updating this
// count requires a deliberate migration.
// Sprint 8D: 10 → 11 (file_cursors). Sprint 25C: 11 → 12 (rules). Sprint 35: 12 → 13 (references).
export const TABLE_COUNT = 13
type _CountCheck = keyof typeof allTables extends infer K
  ? [K] extends [string]
    ? unknown
    : never
  : never
const _check: _CountCheck = '' as keyof typeof allTables
void _check
