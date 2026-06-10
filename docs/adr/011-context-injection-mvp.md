# ADR-011: Context Injection MVP

**Date:** 2026-05-03  
**Status:** Accepted  
**Sprint:** 29 MVP

---

## Context

Agent hooks (Sprint 28) produce findings. Prompt hooks (Sprint 27) produce decisions. Both may
want to inject context into Claude's active context window — e.g. a security-auditor finding that
should inform subsequent tool calls, or background documentation the LLM should reference.

The challenge: context windows have hard token limits. Multiple hooks may want to inject at once.
We need budget-aware, priority-ordered injection with deterministic behavior.

---

## Decision

Ship a pure budget enforcer + 4 strategies in Sprint 29 MVP. Real dedup + A/B framework deferred.

### Budget semantics

Injections are processed in priority order:

1. `critical` — always applied, even past budget. Reason: critical injections are
   security/safety-relevant (e.g. "THIS FILE IS READ-ONLY"). Exceeding budget for safety is
   acceptable; `criticalOverflow=true` is returned so callers can log/alert.

2. `suggested` — applied if tokens fit within budget.

3. `nice-to-have` — applied only if budget is sufficient; first to be dropped.

**Why critical never skips:** A budget-enforcer that can silently drop security context is more
dangerous than one that occasionally exceeds the context window. LLMs truncate gracefully; an
unchecked security bypass does not.

### Strategy implementations

| Strategy | MVP behavior | Sprint 29B target |
|----------|-------------|-------------------|
| `prepend` | content + '\n' + context | same |
| `append` | context + '\n' + content | same |
| `replace-section` | find `## Heading`, replace content; missing → append | same |
| `smart-merge` | same as prepend | embedding-based dedup |

`smart-merge` is intentionally left as a prepend alias in MVP. The real implementation requires:
- Embedding the existing context chunk
- Comparing cosine similarity to the new injection
- Skipping if similarity > threshold (no duplicate information added)

This requires an embedding model call — out of scope for MVP.

### tokensEstimate is caller-provided

We do NOT tokenize in this module. Reasons:
- Different models use different tokenizers (cl100k vs o200k)
- Tokenization libraries are large (~5 MB for tiktoken wasm)
- Rule-of-thumb estimate (1 token ≈ 4 chars) is sufficient for budget gating

Sprint 29B: integrate `@anthropic-ai/tokenizer` for accurate estimates.

---

## Sprint 29B/C/D handoff

| Sprint | Deliverable |
|--------|-------------|
| 29B | `smart-merge`: embedding similarity dedup |
| 29B | Real tokenization via `@anthropic-ai/tokenizer` |
| 29B | A/B framework: injection strategies are versioned and compared on real sessions |
| 29C | Dashboard: injection budget visualization, per-hook context overhead chart |
| 29C | Per-session injection log (what was applied/skipped, why) |
| 29D | FE: injection plan builder, priority editor, budget slider |

---

## Out of scope (this ADR)

- **Real tokenization**: callers provide `tokensEstimate`. Accurate tokenization in 29B.
- **Embedding-based dedup**: `smart-merge` deduplication via cosine similarity is 29B.
- **A/B framework**: comparing injection strategies on real sessions is 29B.
- **Cross-hook dedup**: if 3 hooks inject similar content, dedup across the combined set is
  addressed in 29B's multi-injection dedup pass (not per-injection).
- **Negative budget handling**: budgetTokens=0 or budgetTokens<0 → only critical applies.
  Caller is responsible for sensible budget values.
