// Shared enum schemas — kept 1:1 with openapi.yaml `components.schemas`.
import { z } from 'zod'

export const Scope = z.enum(['global', 'project', 'session'])
export type Scope = z.infer<typeof Scope>

export const SettingsScope = z.enum(['user', 'project', 'local'])
export type SettingsScope = z.infer<typeof SettingsScope>

export const ProviderScope = z.enum(['global', 'project'])
export type ProviderScope = z.infer<typeof ProviderScope>

export const ProviderType = z.enum(['anthropic', 'bedrock', 'vertex', 'foundry', 'custom'])
export type ProviderType = z.infer<typeof ProviderType>

export const AuthType = z.enum(['api_key', 'bearer', 'aws', 'gcp', 'none'])
export type AuthType = z.infer<typeof AuthType>

// Sprint 79 T79-BE-2: extended with 'empty'. 'compacted' kept for backwards compat.
export const SessionStatus = z.enum(['active', 'ended', 'empty', 'compacted'])
export type SessionStatus = z.infer<typeof SessionStatus>

export const LogLevel = z.enum(['minimal', 'standard', 'full'])
export type LogLevel = z.infer<typeof LogLevel>

export const TaskStatus = z.enum(['pending', 'in_progress', 'blocked', 'done', 'deleted'])
export type TaskStatus = z.infer<typeof TaskStatus>

export const ToolCallStatus = z.enum(['success', 'error', 'blocked'])
export type ToolCallStatus = z.infer<typeof ToolCallStatus>

export const HookExecutionType = z.enum(['proxy', 'script', 'prompt', 'agent'])
export type HookExecutionType = z.infer<typeof HookExecutionType>

export const HookActionType = z.enum(['observe', 'block', 'inject', 'notify'])
export type HookActionType = z.infer<typeof HookActionType>

export const HookDecisionKind = z.enum(['allow', 'block', 'inject'])
export type HookDecisionKind = z.infer<typeof HookDecisionKind>

export const ErrorCode = z.enum([
  'bad_request',
  'unauthorized',
  'forbidden',
  'not_found',
  'validation_failed',
  'rate_limited',
  'internal',
  'hook_payload_invalid',
  'settings_locked',
  'provider_active',
])
export type ErrorCode = z.infer<typeof ErrorCode>
