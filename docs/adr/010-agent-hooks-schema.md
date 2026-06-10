# ADR-010: Agent Hooks Schema

**Date:** 2026-05-03  
**Status:** Accepted  
**Sprint:** 28 MVP

---

## Context

Sprint 27 shipped prompt hooks: single-shot Claude API calls for hook decisions. Agent hooks
extend this to full Claude Code subagent spawns — the subagent can use tools (Read, Grep, etc.)
to investigate the tool call before rendering a decision. This enables multi-step reasoning
(e.g. "read the file being modified, then decide if it's a security-sensitive path").

---

## Decision

Ship schema + stub in Sprint 28 MVP. Real Agent SDK spawn in Sprint 28B.

### Schema rationale

**subagentType** distinguishes persona:
- `code-reviewer`: focuses on correctness, style, test coverage
- `security-auditor`: focuses on injection, path traversal, secrets exposure
- `test-generator`: produces test cases as output (resultRouting: inject-context)
- `doc-checker`: verifies documentation changes
- `general-purpose`: no persona bias; user defines full system prompt

**toolsAllowed** = subagent sandbox:
- Default `['Read', 'Grep']` = read-only investigation
- `[]` = pure reasoning, no tool access
- Explicit list prevents privilege escalation: a security-auditor cannot run Bash even if it tries
- Sprint 28B: Agent SDK `allowedTools` parameter maps directly

**resultRouting** determines what happens with findings:
- `inject-context`: findings surface as context to the parent session's next turn
- `log-only`: write to `~/.ccm/data/agent-hook-findings.jsonl`, no decision change
- `notify`: emit SSE event to dashboard; non-blocking
- `block-if-finding`: block original tool call if subagent reports findings (structured output)

**fallback: 'pass-through'** (new value vs Sprint 27's allow/block):
- Means: subagent failure/timeout = don't make a decision; let original tool proceed unchanged
- Distinct from 'allow': 'allow' = "this tool call is approved", 'pass-through' = "I can't decide, don't block"
- Correct semantic for monitoring hooks (log-only, notify) where blocking is never the intent

---

## Concurrency cap rationale

Without a concurrency cap, N agent hooks × M tool calls = O(N×M) concurrent subagents per session.
At ~5s per subagent, a session running 10 tools/min with 3 hooks = 30 concurrent subagent calls.

**concurrencyKey groups hooks into slots:**
- All hooks sharing `concurrencyKey='security'` share 1 concurrency slot
- While one security-auditor is running, subsequent triggers queue (FIFO, timeoutSec applies)
- Sprint 28B: implement via per-key Semaphore in server process

**Default cap** (Sprint 28B): 2 concurrent subagents per key, configurable via `CCM_AGENT_HOOK_CONCURRENCY`.

---

## Sandbox isolation strategy

Subagents are isolated from the parent session by design in the Anthropic Agent SDK:
- Separate context window (parent session context NOT visible unless explicitly injected)
- `toolsAllowed` maps to SDK `allowedTools` — enforced at SDK level
- Subagent cannot read parent memory or write to parent's tool_calls
- Cost is tracked separately (Sprint 28B: `agent_hook_invocations` table)

This isolation is why agent hooks are safe for untrusted promptTemplates: even if the template
causes the subagent to try something unexpected, it cannot access the parent session.

---

## 'pass-through' fallback semantic

```
fallback = 'pass-through':
  subagent fails or times out
  → decision: 'allow' (no obstruction)
  → reason: 'pass-through: subagent unavailable'
  → parent: original tool call proceeds as if hook never fired

fallback = 'allow':
  subagent fails or times out
  → decision: 'allow'
  → reason: 'fallback: allow'
  → parent: original tool call is explicitly approved

fallback = 'block':
  subagent fails or times out
  → decision: 'block'
  → parent: tool call blocked with timeout reason
```

The distinction matters for `resultRouting = 'log-only'` hooks: if the logging subagent fails,
`pass-through` is the correct behavior (don't block production work because logging is down).

---

## Out of scope (this ADR)

- **Result merging across multi-hook chains**: if 3 agent hooks run on the same PreToolUse,
  how are their decisions reconciled? Conservative approach (any 'block' wins) deferred to Sprint 28C.

- **Subagent ↔ subagent communication**: subagents cannot message each other in Sprint 28.
  Shared state via CCM DB (findings table) is the coordination mechanism if needed.

- **Streaming subagent output**: Agent SDK returns complete response at end. Streaming for
  real-time dashboard feedback is a Sprint 28D enhancement.

---

## Sprint 28B/C/D handoff

| Sprint | Deliverable |
|--------|-------------|
| 28B | Real Agent SDK spawn; replace executor-stub.ts |
| 28B | concurrencyKey Semaphore; per-hook invocation tracking |
| 28B | Structured output parsing (`{"finding": ..., "decision": "BLOCK"}`) |
| 28C | Multi-hook decision reconciliation (any-block wins) |
| 28C | Dashboard: agent hook list, findings panel, cost-per-hook |
| 28D | FE: hook builder with subagent type selector + tool list UI |
