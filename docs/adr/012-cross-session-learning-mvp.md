# ADR-012: Cross-Session Learning MVP

**Date:** 2026-05-03  
**Status:** Accepted  
**Sprint:** 30 MVP

---

## Context

CCM has 1780+ sessions with populated tool_calls, tasks, and project paths. Cross-session
learning mines patterns from this history to surface actionable insights: recurring errors,
tool sequence habits, project-specific distributions. These insights can drive context injection
(Sprint 29) and recommendations in the dashboard.

The PRIMARY design constraint: insights must not contain PII, secrets, or filesystem paths.
The redactor lands BEFORE any mining operation.

---

## Decision

Ship redactor + schema + stub in Sprint 30 MVP. Real mining algorithms in Sprint 30B.

### Privacy boundary as primary design

```
raw session data → redactAll() → redacted text → miner → insights
                   ↑
               Privacy boundary
```

`redactAll()` is called on any text before it enters the mining pipeline. This is a
**hard architectural rule** — enforced by documentation and code review, not by type system
(type system enforcement would require a Tagged type like `Redacted<string>`, deferred to 30B).

**Why redactor lands first:** if the mining pipeline were built assuming raw text, retrofitting
redaction would be error-prone (missed code paths). Privacy-by-design means the boundary is
established before any real mining exists.

### Insight schema rationale

```ts
Insight {
  kind:       // tool-pattern | error-pattern | deviation-from-plan | project-distribution
  summary:    // human-readable, already redacted
  sessionIds: // provenance — which sessions contributed
  confidence: // 0–1; how much evidence supports this insight
  data:       // kind-specific payload (structured output from miner)
}
```

`confidence` allows the dashboard to filter low-signal insights. In 30B:
- `tool-pattern`: confidence = frequency / total_sessions (higher = more universal)
- `error-pattern`: confidence = recurrence_count / error_count
- `deviation-from-plan`: confidence = deviation_rate

### Miner stub semantic

`mineInsights(sessionIds)` returns `[]` until Sprint 30B. This is intentional:
- Callers can integrate the async interface now
- No risk of real mining with unredacted data in Sprint 30 MVP
- Sprint 30B replaces the stub file (no API changes)

---

## Sprint 30B/C/D handoff

| Sprint | Deliverable |
|--------|-------------|
| 30B | Tool-sequence N-gram detector (top 5 sequences per project) |
| 30B | Error-pattern detector (cluster by error message similarity) |
| 30B | Cron runner: `mineInsights` on schedule (CCM_LEARNING_CRON=0 2 * * *) |
| 30B | `Tagged<string, 'Redacted'>` type enforcement |
| 30C | deviation-from-plan miner (compares tool_calls to tasks table) |
| 30C | Dashboard: insights panel, per-project pattern cards |
| 30D | Context injection integration: insights auto-injected as sprint context |

---

## Out of scope (this ADR)

- **Embeddings / ML**: all mining is statistical (N-grams, frequency counts). No embedding
  models, no neural nets. Keeps the module lightweight and local-only.
- **Network calls**: redactor + miner are pure functions with no external calls. Privacy data
  never leaves the local machine in this module.
- **A/B framework for insights**: whether insight X improved session quality is a Sprint 30D
  concern requiring feedback loops. MVP ships insights without quality measurement.
- **Insight persistence**: insights are computed on-demand in 30B. Caching to DB deferred to
  30C to avoid premature schema commitment.
