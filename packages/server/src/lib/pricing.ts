/**
 * Sprint 24C T24C-1 — Model pricing table.
 *
 * USD per 1M tokens (input/output). Used for cost_estimate backfill and
 * live cost accumulation in sessions.
 * Fallback: sonnet rate ($3/$15) for unknown models.
 */

export interface PricingPerMillion {
  input: number // USD per 1M input tokens
  output: number // USD per 1M output tokens
}

const PRICING: Record<string, PricingPerMillion> = {
  'claude-opus-4-7': { input: 15, output: 75 },
  'claude-opus-4-6': { input: 15, output: 75 },
  'claude-sonnet-4-6': { input: 3, output: 15 },
  'claude-sonnet-4-5': { input: 3, output: 15 },
  'claude-haiku-4-5': { input: 1, output: 5 },
  'claude-haiku-4-5-20251001': { input: 1, output: 5 },
  'claude-haiku-3-5': { input: 0.8, output: 4 },
}

/** Sonnet rate — used when model is unknown */
const FALLBACK: PricingPerMillion = { input: 3, output: 15 }

/**
 * Compute USD cost for a session's token usage.
 * Returns 0 if tokensIn and tokensOut are both 0.
 */
export function computeCost(args: {
  tokensIn: number
  tokensOut: number
  model?: string | null
}): number {
  const p = (args.model ? PRICING[args.model] : null) ?? FALLBACK
  return (args.tokensIn * p.input + args.tokensOut * p.output) / 1_000_000
}

/**
 * Look up pricing for a named model.
 * Returns null if the model is not in the table.
 */
export function getPricing(model: string): PricingPerMillion | null {
  return PRICING[model] ?? null
}
