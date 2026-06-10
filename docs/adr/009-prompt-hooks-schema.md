# ADR-009: Prompt Hooks Schema

**Date:** 2026-05-03  
**Status:** Accepted  
**Sprint:** 27 MVP

---

## Context

CCM rules (Sprint 25) evaluate tool calls via deterministic bash scripts. A higher-level capability is
desired: users want to define hook decisions via natural-language prompts to Claude, letting the LLM
apply judgment that would be too complex to encode as regex patterns. This is "prompt hooks."

---

## Decision

Ship the schema + template + stub in Sprint 27 MVP. Real API integration lands in Sprint 27B.

### Schema rationale

```ts
PromptHook {
  id            // unique identifier for the hook
  trigger       // 'PreToolUse' | 'PermissionRequest' — two high-value hook points
  promptTemplate // template with ${field.path} interpolation
  model?        // defaults to claude-haiku-4-5 (cheapest, fastest for binary allow/block)
  maxTokens?    // default 256 — response should be short (just ALLOW/BLOCK + reason)
  timeoutMs?    // default 5000 — Claude Code hooks are synchronous; long waits = bad UX
  fallback      // required — 'allow' | 'block'; what to do if API unavailable/times out
  cacheKey?     // fields to use for response caching (Sprint 27C)
}
```

**trigger** is intentionally limited to two events:
- `PreToolUse`: highest value — intercept before any tool executes
- `PermissionRequest`: user-intent signal; useful for "does this match user's stated goal?"

Other events (PostToolUse, SessionStart, etc.) can be added in 27B/C based on dogfood demand.

**fallback is required** (not optional). Callers MUST decide ahead of time what happens when
the API is unavailable. `undefined` fallback = silent fail = security gap.

---

## Cost runaway mitigation (Sprint 27B must implement)

Prompt hooks call the Anthropic API on every matched tool use. A permissive trigger (e.g. all
`PreToolUse` events) in a busy session could generate thousands of API calls.

**Required mitigations for 27B:**

1. **Per-hook token budget**: `maxTokensPerHour` field (default 10,000). Tracked per hook id in
   SQLite. Exceeded → fallback fires without API call, with log warning.

2. **Rate limit window**: max N hook invocations per minute per hook id. Default: 60/min.
   Configurable. Exceeded → fallback.

3. **Fallback on all errors**: any API error (5xx, network, timeout, JSON parse) → fallback decision.
   Never throw out to the hook caller.

4. **Cost estimate**: log estimated cost per hook invocation to the server log. Dashboard (27C)
   surfaces cost-per-hook-per-session.

5. **Model selection**: default `claude-haiku-4-5` ($1/M input, $5/M output). For a 500-token
   prompt + 256-token response, cost ≈ $0.0004/call. At 1000 calls/day ≈ $0.40/day. Acceptable.
   Opus/Sonnet allowed but surfaced with explicit cost warning in dashboard.

---

## Out of scope (this ADR)

- **Prompt injection defense**: We assume the system prompt is anchored with explicit instructions
  to only output ALLOW/BLOCK JSON. The user-supplied tool input flows into the prompt but cannot
  override system-level instructions. Deeper defense (output schema validation, retry on malformed)
  is Sprint 27B work.

- **API key storage**: Reuse Sprint 13A AES-256-GCM encrypted provider profiles. Prompt hooks
  use whichever provider profile is active. No new credential storage needed.

- **Multi-turn conversation**: Single-shot call only. Context window managed by `maxTokens`.
  If users need multi-turn reasoning, they should use agent-mode (separate concern).

---

## Sprint 27B/C/D handoff

| Sprint | Deliverable |
|--------|-------------|
| 27B | Real Anthropic API executor; replaces executor-stub.ts |
| 27B | Per-hook token budget + rate limit window |
| 27B | Structured output parsing (expect `{"decision":"ALLOW","reason":"..."}`) |
| 27C | Response caching keyed on `cacheKey` fields |
| 27C | Dashboard: prompt hook list, test panel, cost-per-hook chart |
| 27D | FE: hook builder UI with template editor + test runner |

---

## Consequences

- **Positive**: Unlocks LLM-powered hook decisions without requiring users to write bash
- **Positive**: Stub lets FE/tester work against the interface before 27B
- **Risk**: API costs if hooks are too permissive — mitigated by per-hook budget (27B)
- **Risk**: Latency impact on Claude Code hooks — mitigated by default 5s timeout + fallback
