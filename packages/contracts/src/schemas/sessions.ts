// Session schemas — mirror openapi.yaml `Session`.
import { z } from 'zod'
import { LogLevel, SessionStatus } from './_enums.js'

export const Session = z.object({
  id: z.string().min(1).max(128),
  projectPath: z.string().max(1024).optional(),
  status: SessionStatus,
  logLevel: LogLevel,
  modelProvider: z.string().max(256).optional(),
  startedAt: z.number().int().nonnegative(),
  endedAt: z.number().int().nonnegative().nullable().optional(),
  tokenInputTotal: z.number().int().nonnegative(),
  tokenOutputTotal: z.number().int().nonnegative(),
  costEstimate: z.number().nonnegative().optional(),
  // Sprint 8 / T_42 — task counts computed at GET time so dashboard
  // session cards can render tasksDone/tasksTotal without N+1 fan-out.
  // Both default to 0 if no tasks exist for the session.
  taskCount: z.number().int().nonnegative().optional(),
  taskDoneCount: z.number().int().nonnegative().optional(),
  // Sprint 52A T52A-8 — error count: tool_calls with status='error' for this session.
  // Always 0 (not null/undefined) when no errors exist.
  errorCount: z.number().int().nonnegative().optional(),
  // Sprint 79 T79-BE-3: how the session was launched.
  // 'cli' | 'sdk-py' | 'sdk-ts' | 'mcp' | 'unknown'
  entrypoint: z.string().max(32).nullable().optional(),
  // Sprint 90D T90D-BE-1: MAX(tool_calls.created_at) for last activity timestamp.
  // null when session has 0 tool_calls (empty sessions).
  lastEventAt: z.number().int().nonnegative().nullable().optional(),
})
export type Session = z.infer<typeof Session>

export const SessionListQuery = z
  .object({
    status: z.string().min(1).max(32).optional(),
    projectPath: z.string().min(1).max(1024).optional(),
    limit: z.coerce.number().int().min(1).max(500).default(50),
    offset: z.coerce.number().int().nonnegative().default(0),
    // Sprint 52A T52A-7 — new filter/sort params
    // search: empty string after trim = no filter (ignored). min(1) is applied post-trim.
    search: z
      .string()
      .max(256)
      .optional()
      .transform((v) => (v?.trim() ? v.trim() : undefined)),
    // errorsOnly: coerce 'true'/'false' strings from query params correctly.
    // z.coerce.boolean() treats any non-empty string as truthy (including 'false').
    errorsOnly: z
      .union([z.literal('true'), z.literal('false'), z.boolean()])
      .transform((v) => v === true || v === 'true')
      .optional(),
    sinceMs: z.coerce.number().int().nonnegative().optional(),
    untilMs: z.coerce.number().int().nonnegative().optional(),
    sortBy: z.enum(['startedAt', 'costEstimate', 'duration', 'errors']).optional(),
    sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
  })
  .refine((d) => d.sinceMs === undefined || d.untilMs === undefined || d.untilMs > d.sinceMs, {
    message: 'untilMs must be greater than sinceMs',
    path: ['untilMs'],
  })
export type SessionListQuery = z.infer<typeof SessionListQuery>

export const SessionListData = z.object({
  items: z.array(Session),
  total: z.number().int().nonnegative(),
})
export type SessionListData = z.infer<typeof SessionListData>
