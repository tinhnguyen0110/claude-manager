// Known-field registry — every documented field from spec §7.
//
// ADR-007 requires that ANY field not in this list survive a read→write
// round-trip verbatim under `unknownFields`. The list is therefore the
// authoritative boundary between "schema'd" and "passthrough" data.
//
// Per-field Zod schemas come from `@ccm/contracts`'s `SettingsKnown` shape
// (no duplication). Where contracts doesn't yet model a field (e.g. `hooks`),
// we accept `z.unknown()` — the field is recognised as known, but its
// internal shape is opaque until a future sprint authors a schema for it.

import { z } from 'zod'
import { SettingsKnown } from '@ccm/contracts'

const knownShape = SettingsKnown.shape

/**
 * Top-level field name → Zod schema. Reader uses the keys to split a parsed
 * settings.json into `known` vs `unknown`. Writer uses the schemas at the
 * boundary to validate caller-supplied known updates (Sprint 3 / T17).
 *
 * **Built on `Object.create(null)`** so that `KNOWN_FIELD_LIST[userField]`
 * cannot accidentally return an inherited `Object.prototype` member when
 * `userField` happens to be `valueOf` / `toString` / `hasOwnProperty` /
 * `__proto__` etc. This is structural defense-in-depth against ADR-007
 * data-loss bugs (T18 found two of them — the second was right here).
 *
 * Even with this base, every read MUST still go through `Object.hasOwn`
 * before assuming the result is a real schema — because spreading a regular
 * object into a `null`-proto base, or refactors that drop the base, would
 * silently re-introduce the bug otherwise.
 */
function buildKnownFieldList(): Record<string, z.ZodTypeAny> {
  const out: Record<string, z.ZodTypeAny> = Object.create(null) as Record<string, z.ZodTypeAny>
  for (const [name, schema] of Object.entries(knownShape)) {
    out[name] = schema as z.ZodTypeAny
  }
  // Claude Code hooks block — present in every real settings.json. Schema is
  // owned by the hooks subsystem (Sprint 4). For ADR-007 purposes we only
  // need to recognise the key.
  out['hooks'] = z.unknown()
  return out
}

export const KNOWN_FIELD_LIST: Record<string, z.ZodTypeAny> = buildKnownFieldList()

/** Read-only set of known field names — fast membership test for the reader. */
export const KNOWN_FIELDS: ReadonlySet<string> = new Set(Object.keys(KNOWN_FIELD_LIST))

/**
 * Documented `env.*` keys per spec §7. Used by the reader to split the `env`
 * sub-object into `known.env.*` vs `unknown.env.*` (no env var should ever
 * be silently dropped — ADR-007).
 *
 * If a new `ANTHROPIC_*` env is added by Claude Code upstream, add it here.
 * Anything not listed is preserved as-is under `unknown.env`.
 */
export const KNOWN_ENV_KEYS: ReadonlySet<string> = new Set([
  // API & auth
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_AUTH_TOKEN',
  // AWS Bedrock auth — Sprint 11 T11-4 (Screen 10a)
  'AWS_BEARER_TOKEN_BEDROCK',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_ACCESS_KEY_ID',
  'AWS_SESSION_TOKEN',
  'ANTHROPIC_MODEL',
  'ANTHROPIC_DEFAULT_SONNET_MODEL',
  'ANTHROPIC_DEFAULT_OPUS_MODEL',
  'ANTHROPIC_DEFAULT_HAIKU_MODEL',
  'ANTHROPIC_CUSTOM_MODEL_OPTION',
  'ANTHROPIC_CUSTOM_MODEL_OPTION_NAME',
  'ANTHROPIC_CUSTOM_MODEL_OPTION_DESCRIPTION',
  'ANTHROPIC_CUSTOM_HEADERS',
  'ANTHROPIC_BETAS',
  'API_TIMEOUT_MS',
  // Feature flags (spec §7 + §11)
  'CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS',
  'CLAUDE_CODE_FORK_SUBAGENT',
  'CLAUDE_AUTO_BACKGROUND_TASKS',
  'CLAUDE_CODE_ENABLE_TELEMETRY',
  'CLAUDE_AUTOCOMPACT_PCT_OVERRIDE',
  'CLAUDE_CODE_DISABLE_CONTEXT_PERSIST',
  'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC',
  'CLAUDE_CODE_DISABLE_ADAPTIVE_THINKING',
  'CLAUDE_CODE_NO_FLICKER',
  'CLAUDE_AGENT_SDK_DISABLE_BUILTIN_AGENTS',
  'CLAUDE_CODE_AUTO_COMPACT_WINDOW',
  'CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR',
  // Bash tuning — Sprint 12 Screen 11
  'BASH_DEFAULT_TIMEOUT_MS',
  'BASH_MAX_TIMEOUT_MS',
  'BASH_MAX_OUTPUT_LENGTH',
  'BASH_DEFAULT_CWD',
  // CCM-specific — Sprint 12 Screen 11
  'CCM_LOGGING_LEVEL',
  'CCM_LOG_FULL_PAYLOADS',
  'CCM_AUTO_INSTALL_HOOKS',
  'CCM_REDACT_SECRETS',
])

export type KnownFieldName = keyof typeof KNOWN_FIELD_LIST

/** Type-only export — tests assert the count is non-zero. */
export const KNOWN_FIELD_COUNT = Object.keys(KNOWN_FIELD_LIST).length
