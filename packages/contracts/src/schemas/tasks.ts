// Task schemas — mirror openapi.yaml `Task`.
import { z } from 'zod'
import { TaskStatus } from './_enums.js'

export const Task = z.object({
  id: z.string().min(1).max(128),
  sessionId: z.string().min(1).max(128),
  title: z.string().min(1).max(512),
  description: z.string().max(8192).optional(),
  status: TaskStatus,
  startedAt: z.number().int().nonnegative().nullable().optional(),
  completedAt: z.number().int().nonnegative().nullable().optional(),
  toolCallCount: z.number().int().nonnegative(),
})
export type Task = z.infer<typeof Task>

// ─── Sprint 17 T17-1: cross-session aggregation response ─────────────────────

/** Item shape returned by GET /api/projects/tasks. */
export const ProjectsTaskItem = z.object({
  id: z.string(),
  sessionId: z.string(),
  title: z.string(),
  description: z.string().nullable().optional(),
  status: z.string(),
  startedAt: z.number().int().nullable().optional(),
  completedAt: z.number().int().nullable().optional(),
  toolCallCount: z.number().int(),
})
export type ProjectsTaskItem = z.infer<typeof ProjectsTaskItem>

/** Response envelope for GET /api/projects/tasks. */
export const ProjectsTasksResponse = z.object({
  success: z.literal(true),
  data: z.object({
    items: z.array(ProjectsTaskItem),
    total: z.number().int().nonnegative(),
    hasMore: z.boolean(),
  }),
})
export type ProjectsTasksResponse = z.infer<typeof ProjectsTasksResponse>
