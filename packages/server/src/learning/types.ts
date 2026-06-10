/**
 * Sprint 30 T30-1 — Cross-session learning types + Zod schema.
 *
 * Insights are mined from session history after redaction.
 * Real mining algorithms deferred to Sprint 30B; this sprint ships schema + stub.
 */

import { z } from 'zod'

// ─── Types ────────────────────────────────────────────────────────────────────

export type InsightKind =
  | 'tool-pattern' // frequently used tool sequences
  | 'error-pattern' // recurring error types + resolutions
  | 'deviation-from-plan' // actual vs planned tool calls
  | 'project-distribution' // tool usage by project path

export interface Insight {
  id: string
  kind: InsightKind
  /** Human-readable summary of the insight (redacted — no PII/secrets) */
  summary: string
  /** Source session IDs that contributed to this insight */
  sessionIds: string[]
  /** Confidence 0–1; higher = more evidence */
  confidence: number
  /** Unix ms when insight was mined */
  createdAt: number
  /** Structured payload; shape depends on kind */
  data: Record<string, unknown>
}

// ─── Zod schema ───────────────────────────────────────────────────────────────

export const InsightZ = z.object({
  id: z.string().min(1),
  kind: z.enum(['tool-pattern', 'error-pattern', 'deviation-from-plan', 'project-distribution']),
  summary: z.string().min(1),
  sessionIds: z.array(z.string()).min(1),
  confidence: z.number().min(0).max(1),
  createdAt: z.number().int().positive(),
  data: z.record(z.string(), z.unknown()),
})
export type InsightZType = z.infer<typeof InsightZ>
