/**
 * Promotion rules — decides which JSONL files should be on tier1 (active
 * per-file fs.watch) vs tier2 (passive chokidar recursive watch).
 *
 * Rule:
 *   - A file is "active" if it received a file event within the last
 *     `activeWindowMs` (default: 5 minutes).
 *   - Evaluate() produces promotion/demotion signals at caller's cadence.
 *   - Caller (watcher/index.ts) reacts by calling Tier1Manager.promote/demote.
 *
 * Design: pure state machine, no filesystem access, no timers created here.
 * Timer management lives in the caller (index.ts sweep interval).
 */

import type { CcmLogger } from '../../logging.js'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface PromotionState {
  jsonlPath: string
  lastEventAt: number
  tier: 'active' | 'passive'
}

export interface PromotionDecision {
  path: string
  nextTier: 'active' | 'passive'
}

export interface PromotionRules {
  /** Call when a file event arrives — updates lastEventAt for the path */
  onFileEvent: (jsonlPath: string) => void
  /** Returns promotion/demotion decisions based on current time. Caller acts on them. */
  evaluate: (nowMs?: number) => PromotionDecision[]
  /** Reset all tracked paths */
  reset: () => void
  /** Get current promotion state for a specific path */
  getState: (jsonlPath: string) => PromotionState | undefined
  /** All tracked paths */
  getAllPaths: () => string[]
}

// ─── Factory ─────────────────────────────────────────────────────────────────

export function createPromotionRules(opts: {
  activeWindowMs?: number
  logger: CcmLogger
}): PromotionRules {
  const activeWindowMs = opts.activeWindowMs ?? 5 * 60_000 // 5 min default
  const stateMap = new Map<string, PromotionState>()

  return {
    onFileEvent(jsonlPath: string): void {
      const existing = stateMap.get(jsonlPath)
      const now = Date.now()
      if (existing) {
        existing.lastEventAt = now
      } else {
        stateMap.set(jsonlPath, {
          jsonlPath,
          lastEventAt: now,
          tier: 'passive', // starts passive; evaluate() will promote
        })
      }
    },

    evaluate(nowMs?: number): PromotionDecision[] {
      const now = nowMs ?? Date.now()
      const decisions: PromotionDecision[] = []

      for (const [path, state] of stateMap) {
        const elapsed = now - state.lastEventAt
        const shouldBeActive = elapsed < activeWindowMs
        const nextTier: 'active' | 'passive' = shouldBeActive ? 'active' : 'passive'

        if (nextTier !== state.tier) {
          decisions.push({ path, nextTier })
          state.tier = nextTier
        }
      }

      return decisions
    },

    reset(): void {
      stateMap.clear()
    },

    getState(jsonlPath: string): PromotionState | undefined {
      return stateMap.get(jsonlPath)
    },

    getAllPaths(): string[] {
      return [...stateMap.keys()]
    },
  }
}
