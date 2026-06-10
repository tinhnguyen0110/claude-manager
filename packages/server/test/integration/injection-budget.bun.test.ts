/**
 * Sprint 29 T29-3 — Injection budget tests.
 */

import { describe, expect, it } from 'bun:test'
import { applyInjections } from '../../src/injection/budget.js'
import type { Injection, InjectionPlan } from '../../src/injection/types.js'

function inj(
  id: string,
  priority: Injection['priority'],
  tokensEstimate: number,
  strategy: Injection['strategy'] = 'prepend',
  extra?: Partial<Injection>,
): Injection {
  return { id, content: `[${id}]`, priority, strategy, tokensEstimate, ...extra }
}

const BASE = 'base context'

describe('applyInjections — happy path', () => {
  it('all 3 injections fit → all applied', () => {
    const plan: InjectionPlan = {
      budgetTokens: 300,
      injections: [
        inj('a', 'critical', 50),
        inj('b', 'suggested', 100),
        inj('c', 'nice-to-have', 100),
      ],
    }
    const r = applyInjections(plan, BASE)
    expect(r.applied).toHaveLength(3)
    expect(r.skipped).toHaveLength(0)
    expect(r.tokensUsed).toBe(250)
    expect(r.criticalOverflow).toBeFalsy()
  })

  it('empty plan → baseContext unchanged', () => {
    const r = applyInjections({ budgetTokens: 100, injections: [] }, BASE)
    expect(r.finalContext).toBe(BASE)
    expect(r.applied).toHaveLength(0)
    expect(r.skipped).toHaveLength(0)
    expect(r.tokensUsed).toBe(0)
  })
})

describe('applyInjections — budget enforcement', () => {
  it('budget exceeded → nice-to-have skipped first', () => {
    const plan: InjectionPlan = {
      budgetTokens: 150,
      injections: [
        inj('crit', 'critical', 100),
        inj('sugg', 'suggested', 100),
        inj('nice', 'nice-to-have', 100),
      ],
    }
    const r = applyInjections(plan, BASE)
    // critical (100) fits → applied; suggested (100) → 200 > 150 → skipped
    // nice-to-have also skipped (100 > 50 remaining after critical)
    expect(r.applied.map((a) => a.id)).toContain('crit')
    expect(r.skipped.map((s) => s.id)).toContain('sugg')
    expect(r.skipped.map((s) => s.id)).toContain('nice')
  })

  it('critical exceeds budget → applied + criticalOverflow=true', () => {
    const plan: InjectionPlan = {
      budgetTokens: 50,
      injections: [inj('big', 'critical', 200)],
    }
    const r = applyInjections(plan, BASE)
    expect(r.applied).toHaveLength(1)
    expect(r.criticalOverflow).toBe(true)
    expect(r.tokensUsed).toBe(200)
  })

  it('0 budget with critical → still applied + criticalOverflow=true', () => {
    const plan: InjectionPlan = {
      budgetTokens: 0,
      injections: [inj('x', 'critical', 100)],
    }
    const r = applyInjections(plan, BASE)
    expect(r.applied).toHaveLength(1)
    expect(r.criticalOverflow).toBe(true)
  })

  it('0 budget with non-critical only → all skipped', () => {
    const plan: InjectionPlan = {
      budgetTokens: 0,
      injections: [inj('a', 'suggested', 1), inj('b', 'nice-to-have', 1)],
    }
    const r = applyInjections(plan, BASE)
    expect(r.applied).toHaveLength(0)
    expect(r.skipped).toHaveLength(2)
  })

  it('priority ordering: critical before suggested before nice-to-have', () => {
    // All 3 same tokensEstimate, budget for exactly 2
    const plan: InjectionPlan = {
      budgetTokens: 200,
      injections: [
        inj('nice', 'nice-to-have', 100), // listed first but lowest priority
        inj('crit', 'critical', 100),
        inj('sugg', 'suggested', 100),
      ],
    }
    const r = applyInjections(plan, BASE)
    // crit + sugg = 200 = budget; nice gets skipped
    const appliedIds = r.applied.map((a) => a.id)
    expect(appliedIds).toContain('crit')
    expect(appliedIds).toContain('sugg')
    expect(r.skipped.map((s) => s.id)).toContain('nice')
  })
})

describe('applyInjections — strategies', () => {
  it('prepend: content goes before base', () => {
    const plan: InjectionPlan = {
      budgetTokens: 100,
      injections: [
        {
          id: 'p',
          content: 'PREFIX',
          priority: 'suggested',
          strategy: 'prepend',
          tokensEstimate: 10,
        },
      ],
    }
    const r = applyInjections(plan, 'BODY')
    expect(r.finalContext).toBe('PREFIX\nBODY')
  })

  it('append: content goes after base', () => {
    const plan: InjectionPlan = {
      budgetTokens: 100,
      injections: [
        {
          id: 'a',
          content: 'SUFFIX',
          priority: 'suggested',
          strategy: 'append',
          tokensEstimate: 10,
        },
      ],
    }
    const r = applyInjections(plan, 'BODY')
    expect(r.finalContext).toBe('BODY\nSUFFIX')
  })

  it('replace-section: existing section replaced', () => {
    const base = '# Doc\n## Context\nold content\n## Other\nstuff'
    const plan: InjectionPlan = {
      budgetTokens: 100,
      injections: [
        {
          id: 'ctx',
          content: 'new content',
          priority: 'suggested',
          strategy: 'replace-section',
          section: 'Context',
          tokensEstimate: 10,
        },
      ],
    }
    const r = applyInjections(plan, base)
    expect(r.finalContext).toContain('## Context\nnew content')
    expect(r.finalContext).not.toContain('old content')
  })

  it('replace-section: missing section → appended', () => {
    const base = '# Doc\n## Other\nstuff'
    const plan: InjectionPlan = {
      budgetTokens: 100,
      injections: [
        {
          id: 'ctx',
          content: 'injected content',
          priority: 'suggested',
          strategy: 'replace-section',
          section: 'NewSection',
          tokensEstimate: 10,
        },
      ],
    }
    const r = applyInjections(plan, base)
    expect(r.finalContext).toContain('## NewSection\ninjected content')
    expect(r.finalContext).toContain('## Other\nstuff')
  })

  it('smart-merge: MVP = prepend', () => {
    const plan: InjectionPlan = {
      budgetTokens: 100,
      injections: [
        {
          id: 'm',
          content: 'MERGED',
          priority: 'suggested',
          strategy: 'smart-merge',
          tokensEstimate: 10,
        },
      ],
    }
    const r = applyInjections(plan, 'BODY')
    expect(r.finalContext).toBe('MERGED\nBODY')
  })
})
