// Event / TimelineEntry / SseEvent / Analytics schemas — mirror openapi.yaml.
import { z } from 'zod'

export const Event = z.object({
  id: z.number().int().min(1),
  sessionId: z.string().max(128).optional(),
  eventType: z.string().min(1).max(64),
  payload: z.unknown(),
  createdAt: z.number().int().nonnegative(),
})
export type Event = z.infer<typeof Event>

export const TimelineEntryKind = z.enum([
  'event',
  'tool_call',
  'task_transition',
  'plan_version',
  'deviation',
  'concern',
])
export type TimelineEntryKind = z.infer<typeof TimelineEntryKind>

export const TimelineEntry = z.object({
  kind: TimelineEntryKind,
  atMs: z.number().int().nonnegative(),
  sessionId: z.string().max(128).optional(),
  ref: z.unknown().optional(),
})
export type TimelineEntry = z.infer<typeof TimelineEntry>

export const TimelineQuery = z.object({
  sinceMs: z.coerce.number().int().nonnegative().optional(),
  untilMs: z.coerce.number().int().nonnegative().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(50),
})
export type TimelineQuery = z.infer<typeof TimelineQuery>

export const SseEventType = z.enum([
  'session_started',
  'session_ended',
  // Sprint 8B — Claude Code Stop event (end-of-turn, NOT end-of-session)
  'claude_stopped',
  'task_changed',
  'tool_call',
  'plan_updated',
  'deviation',
  'concern',
  'hook_triggered',
  'settings_changed',
  'provider_activated',
  'heartbeat',
])
export type SseEventType = z.infer<typeof SseEventType>

export const SseEvent = z.object({
  type: SseEventType,
  atMs: z.number().int().nonnegative(),
  sessionId: z.string().max(128).optional(),
  payload: z.unknown().optional(),
})
export type SseEvent = z.infer<typeof SseEvent>

export const AnalyticsQuery = z.object({
  sinceMs: z.coerce.number().int().nonnegative().optional(),
  untilMs: z.coerce.number().int().nonnegative().optional(),
  projectPath: z.string().min(1).max(1024).optional(),
  provider: z.string().min(1).max(256).optional(),
  // Sprint 38D: tokenSeries bucket granularity.
  // Sprint 76A: extended with 'week', 'month', 'auto'.
  //   'auto' (new default) picks granularity based on span:
  //     ≤1d → hour, ≤60d → day, ≤365d → week, >365d → month
  // Explicit values 'hour'/'day' still respected (backwards compat).
  bucketBy: z.enum(['hour', 'day', 'week', 'month', 'auto']).optional().default('auto'),
})
export type AnalyticsQuery = z.infer<typeof AnalyticsQuery>

// Sprint 24B: agent-usage breakdown query
export const AgentUsageQuery = z.object({
  sinceMs: z.coerce.number().int().nonnegative().optional(),
  untilMs: z.coerce.number().int().nonnegative().optional(),
})
export type AgentUsageQuery = z.infer<typeof AgentUsageQuery>

// Sprint 76 T76-BE-2: per-project aggregation query
export const AnalyticsProjectsQuery = z.object({
  sinceMs: z.coerce.number().int().nonnegative().optional(),
  untilMs: z.coerce.number().int().nonnegative().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(10),
})
export type AnalyticsProjectsQuery = z.infer<typeof AnalyticsProjectsQuery>

export const AnalyticsSummary = z.object({
  totals: z.object({
    sessions: z.number().int().nonnegative(),
    tokensInput: z.number().int().nonnegative(),
    tokensOutput: z.number().int().nonnegative(),
    costEstimate: z.number().nonnegative(),
    hooksActive: z.number().int().nonnegative(),
    // Sprint 51 — new KPI fields for Dashboard stat strip
    errorsToday: z.number().int().nonnegative(),
    tasksCompletedToday: z.number().int().nonnegative(),
    // Sprint 69 T69-2: counts tool_calls.createdAt in window (= tools invoked = hooks fired).
    // Sprint 51 used hookInstances.installedAt (wrong proxy); fixed.
    hooksFiredToday: z.number().int().nonnegative(),
    costPriorPeriod: z.number().nonnegative(),
  }),
  tokenSeries: z.array(
    z.object({
      bucketMs: z.number().int().nonnegative(),
      tokensIn: z.number().int().nonnegative(),
      tokensOut: z.number().int().nonnegative(),
    }),
  ),
  toolDistribution: z.array(
    z.object({
      toolName: z.string().min(1).max(128),
      count: z.number().int().nonnegative(),
    }),
  ),
})
export type AnalyticsSummary = z.infer<typeof AnalyticsSummary>
