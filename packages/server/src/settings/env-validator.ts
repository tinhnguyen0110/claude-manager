/**
 * Per-field type validation for settings.json `env.*` values.
 *
 * Sprint 12 T12-2: validates known env fields against their declared constraints
 * BEFORE the writer is called. Unknown env keys are passed through unchanged
 * (ADR-007 — we never drop user data, only reject malformed known fields).
 *
 * Rules:
 *   - Boolean fields: accept 'true'|'false'|'1'|'0' (strings) or true/false (JS bool)
 *   - Number range fields: parse as integer, check bounds
 *   - Enum fields: exact string match
 *   - Free-string fields: any non-null string (no constraint)
 *
 * Returns an array of FieldError objects — empty array = valid.
 * Caller (settings route) converts these to 422 + error envelope.
 */

export interface EnvFieldError {
  field: string
  value: unknown
  message: string
}

// ─── Field type declarations ──────────────────────────────────────────────────

const BOOL_FIELDS: ReadonlySet<string> = new Set([
  'CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS',
  'CLAUDE_CODE_FORK_SUBAGENT',
  'CLAUDE_AUTO_BACKGROUND_TASKS',
  'CLAUDE_CODE_ENABLE_TELEMETRY',
  'CLAUDE_CODE_DISABLE_CONTEXT_PERSIST',
  'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC',
  'CLAUDE_CODE_DISABLE_ADAPTIVE_THINKING',
  'CLAUDE_CODE_NO_FLICKER',
  'CLAUDE_AGENT_SDK_DISABLE_BUILTIN_AGENTS',
  'CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR',
  'CCM_LOG_FULL_PAYLOADS',
  'CCM_AUTO_INSTALL_HOOKS',
  'CCM_REDACT_SECRETS',
])

const BOOL_VALUES: ReadonlySet<string> = new Set(['true', 'false', '1', '0'])

interface NumberRange {
  min: number
  max: number
}
const NUMBER_RANGE_FIELDS: ReadonlyMap<string, NumberRange> = new Map([
  ['CLAUDE_AUTOCOMPACT_PCT_OVERRIDE', { min: 1, max: 100 }],
  ['BASH_DEFAULT_TIMEOUT_MS', { min: 1_000, max: 600_000 }],
  ['BASH_MAX_TIMEOUT_MS', { min: 1_000, max: 3_600_000 }],
  ['BASH_MAX_OUTPUT_LENGTH', { min: 100, max: 10_000_000 }],
])

const ENUM_FIELDS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['CCM_LOGGING_LEVEL', new Set(['silent', 'error', 'warn', 'info', 'debug', 'trace'])],
])

// ─── Validator ────────────────────────────────────────────────────────────────

/**
 * Validate the `env` sub-object of a settings update.
 * Only validates KNOWN constrained fields — unknown keys are left to ADR-007 passthrough.
 *
 * @param env  The `known.env` object from the PUT request body.
 * @returns    Array of field-level errors. Empty = valid.
 */
export function validateEnvFields(env: Record<string, unknown>): EnvFieldError[] {
  const errors: EnvFieldError[] = []

  for (const [key, value] of Object.entries(env)) {
    if (value === null || value === undefined) continue

    // Boolean fields
    if (BOOL_FIELDS.has(key)) {
      const strVal = typeof value === 'boolean' ? String(value) : String(value)
      if (!BOOL_VALUES.has(strVal.toLowerCase())) {
        errors.push({
          field: `env.${key}`,
          value,
          message: `env.${key}: expected boolean value ('true', 'false', '1', or '0'), got '${value}'`,
        })
      }
      continue
    }

    // Number range fields
    const range = NUMBER_RANGE_FIELDS.get(key)
    if (range) {
      const num = typeof value === 'number' ? value : Number(value)
      if (!Number.isFinite(num) || !Number.isInteger(num)) {
        errors.push({
          field: `env.${key}`,
          value,
          message: `env.${key}: expected integer, got '${value}'`,
        })
        continue
      }
      if (num < range.min || num > range.max) {
        errors.push({
          field: `env.${key}`,
          value,
          message: `env.${key}: value ${num} out of range [${range.min}, ${range.max}]`,
        })
      }
      continue
    }

    // Enum fields
    const enumSet = ENUM_FIELDS.get(key)
    if (enumSet) {
      const strVal = String(value)
      if (!enumSet.has(strVal)) {
        errors.push({
          field: `env.${key}`,
          value,
          message: `env.${key}: expected one of [${[...enumSet].join(', ')}], got '${value}'`,
        })
      }
      continue
    }

    // Free-string fields (no constraint — anything goes as long as it's a string-able value)
    // Unknown keys also fall through here — ADR-007 passthrough
  }

  return errors
}
