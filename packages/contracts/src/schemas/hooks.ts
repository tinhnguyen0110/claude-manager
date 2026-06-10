// Hook schemas — mirror openapi.yaml `HookDefinition`, `HookInstance`,
// `HookUpdate` discriminated union, all hook payloads, and `HookDecision`.
import { z } from 'zod'
import { HookActionType, HookDecisionKind, HookExecutionType, Scope } from './_enums.js'

// ─── Definitions / instances ──────────────────────────────────────────────

export const HookDefinition = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(128),
  description: z.string().max(2048).optional(),
  triggerEvent: z.string().min(1).max(64),
  triggerMatcher: z.string().max(512).optional(),
  executionType: HookExecutionType,
  actionType: HookActionType,
  conditionSchema: z.unknown().optional(),
  payloadTemplate: z.string().max(16384).optional(),
  isBuiltin: z.boolean(),
  createdAt: z.number().int().nonnegative(),
})
export type HookDefinition = z.infer<typeof HookDefinition>

export const HookDefinitionCreate = z.object({
  name: z.string().min(1).max(128),
  description: z.string().max(2048).optional(),
  triggerEvent: z.string().min(1).max(64),
  triggerMatcher: z.string().max(512).optional(),
  executionType: HookExecutionType,
  actionType: HookActionType,
  conditionSchema: z.unknown().optional(),
  payloadTemplate: z.string().max(16384).optional(),
})
export type HookDefinitionCreate = z.infer<typeof HookDefinitionCreate>

export const HookInstance = z.object({
  id: z.string().min(1).max(128),
  definitionId: z.string().min(1).max(128),
  scope: Scope,
  projectPath: z.string().max(1024).optional(),
  enabled: z.boolean(),
  overrides: z.unknown().optional(),
  installedAt: z.number().int().nonnegative(),
})
export type HookInstance = z.infer<typeof HookInstance>

export const HookUpdateDefinition = z.object({
  kind: z.literal('definition'),
  name: z.string().min(1).max(128).optional(),
  description: z.string().max(2048).optional(),
  triggerMatcher: z.string().max(512).optional(),
  executionType: HookExecutionType.optional(),
  actionType: HookActionType.optional(),
  conditionSchema: z.unknown().optional(),
  payloadTemplate: z.string().max(16384).optional(),
})
export type HookUpdateDefinition = z.infer<typeof HookUpdateDefinition>

export const HookUpdateInstance = z.object({
  kind: z.literal('instance'),
  scope: Scope.optional(),
  projectPath: z.string().max(1024).optional(),
  enabled: z.boolean().optional(),
  overrides: z.unknown().optional(),
})
export type HookUpdateInstance = z.infer<typeof HookUpdateInstance>

export const HookUpdate = z.discriminatedUnion('kind', [HookUpdateDefinition, HookUpdateInstance])
export type HookUpdate = z.infer<typeof HookUpdate>

export const HookDeleteQuery = z.object({
  kind: z.enum(['definition', 'instance']),
})
export type HookDeleteQuery = z.infer<typeof HookDeleteQuery>

export const HookListQuery = z.object({
  scope: Scope.optional(),
  builtinOnly: z.coerce.boolean().default(false),
})
export type HookListQuery = z.infer<typeof HookListQuery>

export const HookListData = z.object({
  definitions: z.array(HookDefinition),
  instances: z.array(HookInstance),
})
export type HookListData = z.infer<typeof HookListData>

// Sprint 8E: Hook payload schemas (HookPayloadBase + 9 event payloads) removed.
// Tracing pipeline (JSONL + cold-start + watcher) replaces hook-based ingestion.
// Hook management schemas (HookDefinition, HookInstance, etc.) kept for Hook Manager UI.
// HookDecision kept for Sprint 25 Rule Engine (Tier 1 block/protect).
//
// Removed: HookPayloadBase, SessionStartPayload, PreToolUsePayload, PostToolUsePayload,
//          SessionEndPayload, StopPayload, TaskHookPayload, UserPromptPayload,
//          PostCompactPayload, PermissionHookPayload
// Reference: docs/FINDINGS-2026-05-02.md + sprints/end_sprint_8E.md

export const HookDecision = z.object({
  decision: HookDecisionKind,
  reason: z.string().max(2048).optional(),
  context: z.string().max(16384).optional(),
})
export type HookDecision = z.infer<typeof HookDecision>
