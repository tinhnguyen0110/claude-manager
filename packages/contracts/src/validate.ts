// Generic Zod validation helper used by both the server middleware and any
// frontend code that wants to defensively re-validate API responses.
import { z } from 'zod'

export interface FieldError {
  path: (string | number)[]
  message: string
  code?: string
}

export type ValidateResult<T> =
  | { success: true; data: T }
  | { success: false; fieldErrors: FieldError[] }

/**
 * Run a Zod schema against `input`. Returns a discriminated result with
 * structured `fieldErrors` on failure (matches OpenAPI `ErrorDetails.fieldErrors`).
 */
export function validate<S extends z.ZodTypeAny>(
  schema: S,
  input: unknown,
): ValidateResult<z.infer<S>> {
  const parsed = schema.safeParse(input)
  if (parsed.success) {
    return { success: true, data: parsed.data as z.infer<S> }
  }
  const fieldErrors: FieldError[] = parsed.error.issues.map((issue) => ({
    path: [...issue.path] as (string | number)[],
    message: issue.message,
    code: issue.code,
  }))
  return { success: false, fieldErrors }
}
