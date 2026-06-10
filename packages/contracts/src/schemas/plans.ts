// Plan schemas — mirror openapi.yaml `Plan`.
import { z } from 'zod'

export const Plan = z.object({
  id: z.string().min(1).max(128),
  sessionId: z.string().min(1).max(128),
  content: z.string().max(65536),
  version: z.number().int().min(1),
  createdAt: z.number().int().nonnegative(),
  // Sprint 77 T77-BE-6/scope-change: plan provenance fields.
  // 'legacy' removed — all plans now sourced from ExitPlanMode.
  planFilePath: z.string().max(2048).nullable().optional(),
  source: z.enum(['ExitPlanMode']).optional(),
})
export type Plan = z.infer<typeof Plan>
