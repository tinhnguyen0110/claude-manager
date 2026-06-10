# ADR-008 — Rule Engine schema (Sprint 25)

**Date:** 2026-05-03
**Status:** Accepted (MVP — schema may extend in 25B/C as wiring + UI surface needs)
**Sprint:** 25

## Context

CCM defines hooks (Sprint 9-10) but the `condition_schema` field on hook_definitions has been a placeholder since Sprint 4 (always `null`). To make hooks expressive — block specific commands, warn on dangerous edits, gate permissions — we need a typed, evaluable rule schema.

Hook execution is owned by Claude Code itself (settings.json `hooks.*` entries → bash scripts Claude Code runs). CCM's role is to DEFINE rules + EVALUATE them; the evaluation runtime can be:
- Inlined into a generated bash script (Sprint 25B candidate)
- A side-process JSON-RPC call (alternative)
- Static analysis at hook-creation time (lint mode)

Sprint 25 ships ONLY the typed schema + pure evaluator function. No wiring, no UI. This ADR documents the design contract for downstream sprints.

## Decision

### Schema

```typescript
type Matcher =
  | { kind: 'eq';       field: string; value: string }
  | { kind: 'ne';       field: string; value: string }
  | { kind: 'regex';    field: string; pattern: string }
  | { kind: 'in';       field: string; values: string[] }
  | { kind: 'contains'; field: string; value: string }

type Condition =
  | Matcher
  | { kind: 'and'; clauses: Condition[] }
  | { kind: 'or';  clauses: Condition[] }
  | { kind: 'not'; clause: Condition }

type Action = 'allow' | 'block' | 'warn'

interface Rule {
  id: string
  condition: Condition
  action: Action
  reason?: string
}
```

### Evaluator semantics

- **Pure function**: same input → same output, no side effects. Verified via tests.
- **Field lookup**: dot notation. `'input.command'` → `payload.input.command`. Missing field → matcher returns false (NOT throw).
- **Regex**: compiled per call (cache later if hot path emerges). Invalid pattern → match false (try/catch).
- **Type mismatch**: field is object/number when matcher expects string → match false.
- **Empty AND/OR**: `{kind:'and', clauses:[]}` returns FALSE (vacuous-truth would be confusing UX — a "match nothing" rule should match nothing, not everything).
- **NOT**: simple negation of nested clause result.

### Evaluation order (for sprints 25B+)

When multiple rules match the same payload (out of scope this sprint but documented for downstream):

1. Rules evaluate in order (caller-defined; UI will let users reorder).
2. **First match wins** — first rule whose condition matches determines the action.
3. **Action priority** if multiple rules match the SAME payload AND the implementation needs to pick one: `block > warn > allow`. Block is the safest decision.

### Out of scope (for future ADRs / sprints)

- **Comparators** beyond eq/ne/regex/in/contains (gt/lt/range — would need typed numeric fields)
- **JSONPath** (current dot notation is sufficient for known payload shapes)
- **Field type coercion** (everything stringified at lookup; no auto-cast)
- **Time-windowed rules** (e.g. "block Bash if > 50 calls in last hour" — needs runtime state, not pure function)
- **Rule composition references** (e.g. `{kind:'ref', ruleId:'shared-base'}` — defer until duplication observed)

## Consequences

### Positive

- **Type-safe condition definitions** — discriminated unions enforce shape at compile time + runtime via Zod.
- **Pure-function testability** — evaluator has no I/O, no clock, no random; trivial to unit test with property-based tests later.
- **Reusable** — same evaluator for: hook generation (25B), live evaluation in CCM API (future), static analysis (future).
- **Composable** — and/or/not enable expressive rules without a custom DSL.

### Negative / Risks

- **5 matchers may be too few**: real-world rules might want startsWith/endsWith/length-comparison. Add as needed.
- **No numeric matchers**: blocks rules like "command.length > 1000". Add gt/lt when first such rule attempted.
- **Empty AND/OR returns false**: deliberate but may surprise users. Document in 25C UI + add lint warning if user constructs empty clause.
- **Regex compiled per call**: 1.07ms/1000 evaluations is fast enough for foreseeable use. Cache if hot path emerges.

## Performance

Sprint 25 measured: 1.07ms for 1000 evaluations of a moderately-complex rule (AND of 2 matchers including regex). Well under 10ms gate. Pure function = no contention.

## Sprint 25B/C/D handoff

- **25B** (wiring): Rule → bash script generator. Read condition tree, emit shell that performs equivalent checks and exits 0/1 for allow/block. Zod schema validates user-provided JSON before generation.
- **25C** (UI): Rule builder in Hook Manager. Each matcher kind = a form field. AND/OR/NOT = visual nesting. Test panel: paste a payload, see action.
- **25D** (release): Full E2E + v2.0.0 release (CEO-gated like Sprint 15D).

## References

- `packages/server/src/rules/evaluator.ts` — implementation
- `packages/server/test/integration/rules-evaluator.bun.test.ts` — 28 tests (5 spec rules + edge cases + pure-fn proof + perf bench)
- Sprint 4 ADR-005 — original "rule engine schema-ready" placeholder for `condition_schema` field
- `sprints/plan_sprint_25.md` — sprint plan
