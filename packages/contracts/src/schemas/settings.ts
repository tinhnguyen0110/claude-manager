// Settings schemas — mirror openapi.yaml `SettingsKnown`, `SettingsPayload`,
// `SettingsUpdate`. ADR-007: unknownFields preserved verbatim through write.
import { z } from 'zod'
import { SettingsScope } from './_enums.js'

const EffortLevel = z.enum(['low', 'medium', 'high', 'xhigh', 'max'])
const AutoUpdatesChannel = z.enum(['latest', 'stable'])

export const SettingsKnown = z
  .object({
    model: z.string().max(256).optional(),
    availableModels: z.array(z.string().min(1).max(256)).optional(),
    modelOverrides: z.record(z.string(), z.string().max(256)).optional(),
    advisorModel: z.string().max(256).optional(),
    env: z.record(z.string(), z.string().max(8192)).optional(),
    apiKeyHelper: z.string().max(1024).optional(),
    awsCredentialExport: z.string().max(1024).optional(),
    awsAuthRefresh: z.string().max(1024).optional(),
    gcpAuthRefresh: z.string().max(1024).optional(),
    effortLevel: EffortLevel.optional(),
    alwaysThinkingEnabled: z.boolean().optional(),
    fastMode: z.boolean().optional(),
    autoMemoryEnabled: z.boolean().optional(),
    autoMemoryDirectory: z.string().max(1024).optional(),
    autoDreamEnabled: z.boolean().optional(),
    cleanupPeriodDays: z.number().int().min(0).max(3650).optional(),
    plansDirectory: z.string().max(1024).optional(),
    defaultShell: z.string().max(64).optional(),
    language: z.string().max(64).optional(),
    theme: z.string().max(64).optional(),
    spinnerTipsEnabled: z.boolean().optional(),
    prefersReducedMotion: z.boolean().optional(),
    syntaxHighlightingDisabled: z.boolean().optional(),
    terminalTitleFromRename: z.boolean().optional(),
    autoUpdatesChannel: AutoUpdatesChannel.optional(),
    minimumVersion: z.string().max(64).optional(),
    attribution: z
      .object({
        coAuthoredBy: z.boolean().optional(),
        coAuthorName: z.string().max(256).optional(),
        coAuthorEmail: z.string().email().max(256).optional(),
      })
      .optional(),
    includeGitInstructions: z.boolean().optional(),
    respectGitignore: z.boolean().optional(),
    disableAllHooks: z.boolean().optional(),
    feedbackSurveyRate: z.number().min(0).max(1).optional(),
    enabledPlugins: z.record(z.string(), z.boolean()).optional(),
    extraKnownMarketplaces: z
      .record(
        z.string(),
        z.object({
          owner: z.string().max(128).optional(),
          repo: z.string().max(128).optional(),
        }),
      )
      .optional(),
    statusLine: z
      .object({
        type: z.enum(['command', 'none']).optional(),
        command: z.string().max(1024).optional(),
        padding: z.number().int().min(0).max(32).optional(),
      })
      .optional(),
    // Sprint 50A — Claude Code permissions block (allow/deny tool patterns).
    // Round-trip preserved verbatim; CCM doesn't enforce allow/deny semantics
    // (Claude Code itself does that). Future Sprint may add a UI editor.
    permissions: z
      .object({
        allow: z.array(z.string().max(256)).optional(),
        deny: z.array(z.string().max(256)).optional(),
        ask: z.array(z.string().max(256)).optional(),
      })
      .passthrough()
      .optional(),
  })
  .strict()
export type SettingsKnown = z.infer<typeof SettingsKnown>

/**
 * Unknown-fields blob — verbatim key/value pairs the server does not model.
 * ADR-007: NEVER drop, NEVER reshape on read/write.
 */
export const UnknownFields = z.record(z.string(), z.unknown())
export type UnknownFields = z.infer<typeof UnknownFields>

export const SettingsPayload = z.object({
  scope: SettingsScope,
  path: z.string().max(1024).optional(),
  known: SettingsKnown,
  unknownFields: UnknownFields,
  updatedAt: z.number().int().nonnegative().optional(),
})
export type SettingsPayload = z.infer<typeof SettingsPayload>

export const SettingsUpdate = z.object({
  known: SettingsKnown.optional(),
  unknownFields: UnknownFields.optional(),
})
export type SettingsUpdate = z.infer<typeof SettingsUpdate>

export const SettingsScopeQuery = z.object({
  scope: SettingsScope,
})
export type SettingsScopeQuery = z.infer<typeof SettingsScopeQuery>
