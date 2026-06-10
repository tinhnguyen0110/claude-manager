/**
 * Field validation helpers — pure functions for client-side pre-validation.
 * Server validates via Zod; these are for fast, local feedback only.
 * Returns an error string on failure, null on pass.
 */

export interface LengthOptions {
  min?: number
  max?: number
  label?: string
}

/** Validate string length. Returns null if valid. */
export function validateLength(value: string, opts: LengthOptions): string | null {
  const { min, max, label = 'Value' } = opts
  const len = value.length

  if (min != null && len < min) {
    return `${label} must be at least ${min} character${min === 1 ? '' : 's'}`
  }
  if (max != null && len > max) {
    return `${label} must be at most ${max} character${max === 1 ? '' : 's'}`
  }
  return null
}

/** Validate string against a regex pattern. Returns null if valid. */
export function validateRegex(value: string, pattern: RegExp, message: string): string | null {
  return pattern.test(value) ? null : message
}

export interface RangeOptions {
  min?: number
  max?: number
  label?: string
}

/** Validate a number is within [min, max]. Returns null if valid. */
export function validateRange(value: number, opts: RangeOptions): string | null {
  const { min, max, label = 'Value' } = opts

  if (!Number.isFinite(value)) return `${label} must be a finite number`
  if (min != null && value < min) return `${label} must be ≥ ${min}`
  if (max != null && value > max) return `${label} must be ≤ ${max}`
  return null
}
