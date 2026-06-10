// Provider profile schemas — mirror openapi.yaml `ProviderProfile`,
// `ProviderProfileCreate`, `ProviderProfileUpdate` (ADR-008, Screen 16).
import { z } from 'zod'
import { AuthType, ProviderScope, ProviderType } from './_enums.js'

const ModelMappings = z.object({
  sonnet: z.string().min(1).max(256),
  opus: z.string().min(1).max(256),
  haiku: z.string().min(1).max(256),
})

const ModelMappingsPartial = z.object({
  sonnet: z.string().min(1).max(256).optional(),
  opus: z.string().min(1).max(256).optional(),
  haiku: z.string().min(1).max(256).optional(),
})

export const ProviderProfile = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(128),
  providerType: ProviderType,
  baseUrl: z.string().max(2048).optional(),
  authType: AuthType,
  // Sprint 50D: plain text. Single-user dev tool on loopback; if attacker has
  // filesystem access, secrets already leak via ~/.claude/settings.json + env.
  // Encryption was theatre. Empty string = legacy `gcm:` row that lost its key.
  authValue: z.string().max(8192).default(''),
  modelMappings: ModelMappings,
  extraEnv: z.record(z.string(), z.string().max(8192)).optional(),
  isActive: z.boolean(),
  scope: ProviderScope,
  projectPath: z.string().max(1024).optional(),
  createdAt: z.number().int().nonnegative(),
})
export type ProviderProfile = z.infer<typeof ProviderProfile>

export const ProviderProfileCreate = z.object({
  name: z.string().min(1).max(128),
  providerType: ProviderType,
  baseUrl: z.string().max(2048).optional(),
  authType: AuthType,
  authValue: z.string().max(8192).optional(),
  modelMappings: ModelMappings,
  extraEnv: z.record(z.string(), z.string().max(8192)).optional(),
  scope: ProviderScope,
  projectPath: z.string().max(1024).optional(),
})
export type ProviderProfileCreate = z.infer<typeof ProviderProfileCreate>

export const ProviderProfileUpdate = z.object({
  name: z.string().min(1).max(128).optional(),
  baseUrl: z.string().max(2048).optional(),
  authType: AuthType.optional(),
  authValue: z.string().max(8192).optional(),
  modelMappings: ModelMappingsPartial.optional(),
  extraEnv: z.record(z.string(), z.string().max(8192)).optional(),
  scope: ProviderScope.optional(),
  projectPath: z.string().max(1024).optional(),
})
export type ProviderProfileUpdate = z.infer<typeof ProviderProfileUpdate>

export const ProviderListQuery = z.object({
  scope: ProviderScope.optional(),
})
export type ProviderListQuery = z.infer<typeof ProviderListQuery>
