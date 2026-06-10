// ToolCall schemas — mirror openapi.yaml `ToolCall`.
import { z } from 'zod'
import { ToolCallStatus } from './_enums.js'

export const ToolCall = z.object({
  id: z.string().min(1).max(128),
  sessionId: z.string().min(1).max(128),
  toolName: z.string().min(1).max(128),
  input: z.unknown().optional(),
  output: z.unknown().optional(),
  // durationMs: always null in current data. tool_calls rows are PostToolUse events
  // (createdAt = completion time). PreToolUse rows have different IDs with no FK back,
  // so start-time is unrecoverable without a schema change. Sprint 53A T53A-4 finding.
  // FE approximates per-call duration as nextCall.createdAt - thisCall.createdAt.
  durationMs: z.number().int().nonnegative().nullable().optional(),
  status: ToolCallStatus,
  createdAt: z.number().int().nonnegative(),
  // Sprint 53A T53A-5: first 80 chars of output stringified, for tooltip preview.
  // undefined when output is null/undefined.
  outputPreview: z.string().max(80).optional(),
})
export type ToolCall = z.infer<typeof ToolCall>

export const ToolCallListQuery = z.object({
  toolName: z.string().min(1).max(128).optional(),
  status: z.string().min(1).max(32).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  offset: z.coerce.number().int().nonnegative().default(0),
})
export type ToolCallListQuery = z.infer<typeof ToolCallListQuery>

export const ToolCallListData = z.object({
  items: z.array(ToolCall),
  total: z.number().int().nonnegative(),
})
export type ToolCallListData = z.infer<typeof ToolCallListData>
