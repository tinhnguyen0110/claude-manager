// Canonical CCM response envelopes. Mirrors openapi.yaml `Envelope`,
// `ErrorEnvelope`, `ErrorDetails`. Used by every non-204 endpoint.
import { z } from 'zod'
import { ErrorCode } from './_enums.js'

export const ErrorDetails = z.object({
  code: ErrorCode,
  message: z.string().min(1).max(2048),
  fieldErrors: z
    .array(
      z.object({
        path: z.array(z.union([z.string(), z.number().int()])),
        message: z.string().max(1024),
        code: z.string().max(64).optional(),
      }),
    )
    .optional(),
})
export type ErrorDetails = z.infer<typeof ErrorDetails>

/**
 * Build a success-envelope schema parameterised by the `data` payload.
 * Usage:  const SessionResponse = successEnvelope(Session)
 */
export function successEnvelope<T extends z.ZodTypeAny>(data: T) {
  return z.object({
    success: z.literal(true),
    data,
    warning: z.string().max(2048).optional(),
  })
}

/** Generic success envelope where the data shape is unknown / dynamic. */
export const Envelope = z.object({
  success: z.boolean(),
  data: z.unknown().optional(),
  warning: z.string().max(2048).optional(),
  error: ErrorDetails.optional(),
})
export type Envelope = z.infer<typeof Envelope>

export const ErrorEnvelope = z.object({
  success: z.literal(false),
  error: ErrorDetails,
  warning: z.string().max(2048).optional(),
})
export type ErrorEnvelope = z.infer<typeof ErrorEnvelope>

export const HealthData = z.object({
  status: z.literal('ok'),
  version: z.string().min(1),
  uptimeMs: z.number().int().nonnegative().optional(),
})
export type HealthData = z.infer<typeof HealthData>

export const HealthEnvelope = successEnvelope(HealthData)
export type HealthEnvelope = z.infer<typeof HealthEnvelope>

export const HookAckBody = z.object({
  received: z.boolean(),
  recordedAt: z.number().int().nonnegative(),
  eventId: z.number().int().positive().optional(),
})
export type HookAckBody = z.infer<typeof HookAckBody>
