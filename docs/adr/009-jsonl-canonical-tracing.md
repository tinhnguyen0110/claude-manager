# ADR-009: JSONL canonical observability (replaces hook-based ingestion)

**Status:** Accepted
**Date:** 2026-05-03 (Sprint 8C → 8D → 8E)
**Supersedes:** ADR-003 (hook fail-safe) — narrowed scope to Tier 1 only
**Related:** ADR-010 (two-tier watcher), ADR-011 (byte-offset cursors)

## Context

Sprint 1-8 shipped a hook-based observability architecture: ccm receives 9 hook events from Claude Code (SessionStart, PreToolUse, PostToolUse, TaskCreated, etc.), persists to SQLite, broadcasts via SSE to dashboard.

Sprint 8C (2026-05-02) discovered through empirical analysis of `/home/watercry/.intent-mirror/log.txt` (88,718 real Claude Code payloads):

1. **Schema mismatch:** every real Claude Code hook payload uses snake_case (`session_id`, `tool_name`, `tool_input`, `tool_response`, `duration_ms`); ccm schemas used camelCase. Every real payload silent-422-failed. Tests passed because they used camelCase too (closed-loop self-confirming).

2. **Phantom required field:** ccm required `status` on PostToolUse; Claude Code never sends it. Third required-field failure beyond rename mismatches.

3. **Tool response type variance:** ccm assumed object; reality was object|array|string depending on tool family.

4. **Dead events:** TaskCreated/TaskCompleted hook events not fired by current Claude Code versions. Tasks live as `tool_use` entries with `name == "TodoWrite"` inside assistant messages of session JSONL transcripts.

5. **Session resilience gap:** when ccm server is down, hook events are LOST (HTTP delivery failed). User loses observability for the duration.

6. **Spec gap:** Claude Code writes `~/.claude/projects/<encoded>/<sessionUuid>.jsonl` continuously for its OWN purposes (history, replay). This is the canonical record. Hooks are downstream notifications about what's already in the JSONL.

## Decision

Replace hook-based observability with **JSONL file watching + parsing**. Hooks reduced to Tier 1 only (block/protect: PreToolUse decision, PermissionRequest decision — Sprint 25 Rule Engine wires here).

Architecture:
```
~/.claude/projects/**/*.jsonl  ← Claude Code writes (canonical)
        ↓ chokidar passive watch + tier1 active fs.watch
        ↓ + cold-start catchup on boot (replay missed since last cursor)
parser/jsonl-incremental.ts (byte-offset cursor — see ADR-011)
        ↓
parser/line-router.ts (type → handlers)
        ↓
parser/shapes/* (TodoWrite, tool_use, system_compact, text, thinking)
        ↓
sync/db-writer.ts (sync transaction)
        ↓
SQLite (events.source_jsonl_path NOT NULL = tracing-derived)
        ↓
SSE broadcaster → /sse stream
        ↓
HTTP routes /api/tracing/* (auth + rate-limit)
        ↓
Dashboard
```

## Consequences

### Positive
1. **Server-down resilience:** Claude Code keeps writing JSONL when ccm server is down. On next `ccm serve` boot, cold-start catchup replays everything since last cursor. No data loss.
2. **Canonical schema:** JSONL is what Claude Code writes for itself. Schema is stable (Claude Code maintains it, not us reverse-engineering hook shapes).
3. **No `ccm init` friction for observability:** zero install required (just `ccm serve` works). Tier 1 hooks (block/protect) are opt-in.
4. **Richer data:** JSONL exposes `compact_boundary` metadata, `file-history-snapshot`, `forkedFrom` lineage, full `usage.iterations[]` (cache hit ratios, server_tool_use, ephemeral cache breakdown), `subagents/agent-*.jsonl` companion files. None of these were available via hooks.
5. **Replay-from-history for free:** any session in `~/.claude/projects/` is queryable retroactively, not just sessions started after `ccm init`.
6. **Single ingestion path:** no race between hook and JSONL writes; JSONL is sole source.
7. **TodoWrite as plan source:** Sprint 18 Plan Viewer simplified — extract from `tool_use[name="TodoWrite"]` instead of needing separate plan-event hook.

### Negative
1. **One-time refactor cost:** Sprint 8D-8E spent ~25 hours building tracer + cutover. Sprint 4-8 hook work partially wasted (~600 LOC deleted in Sprint 8E).
2. **Dependency on `~/.claude/projects/` directory:** if user disables JSONL writing (privacy mode? — not yet observed), tracing breaks. No fallback.
3. **Cold-start latency:** 2613-file dataset = 47s first-boot replay (18ms/file). Acceptable one-time cost; subsequent boots near-instant via cursor skip.
4. **SessionStart hook still installed (narrow scope):** for tier-1 promotion of active session files (200ms vs 5min latency). Not strictly required but improves live UX.
5. **Subagent file convention dependency:** `<sessionUuid>/subagents/agent-<id>.jsonl` is undocumented Claude Code convention. If Claude Code changes this, our subagent walker breaks.

### Neutral / future
- Sprint 9 HookManager UI scope shrinks to Tier 1 rule engine (block/protect) — bigger UX simplification.
- Sprint 24 Analytics scope expands to cost analyzer using `usage.iterations[]` (cache hit ratio, ephemeral 1h vs 5m, server_tool_use).
- ADR-003 (hook fail-safe) still applies to Tier 1 hooks but narrower scope.

## Implementation

- Sprint 8D (8 commits, `40cc9b7..87207e5`): built parser, watcher, cold-start, routes, parallel to existing hooks
- Sprint 8E (2 commits, `1ac3057..6567220`): cutover dashboard + delete legacy hook receivers
- Sprint 8F: spec banner + ADR-009/010/011 + MILESTONE doc + tag v0.2.0-rc1
- Empirical proof at end of Sprint 8E: dashboard renders 1,784 sessions + 72.8k tool_calls from real JSONL data via `/api/tracing/*`. Performance: plans endpoint 1ms, page TTI 1ms.

## Alternatives considered

1. **Fix hook schema reality, keep hook ingestion** — Sprint 8C did this. Worked but didn't solve server-down data loss. Hook approach fundamentally lossy.
2. **Dual ingestion (both hooks + JSONL)** — too complex, introduces dedup logic, no net benefit since JSONL is canonical.
3. **Polling JSONL every N seconds** — works but high latency (1-30s). Watcher (chokidar/inotify) sub-100ms.
4. **JSONL replay only on boot, no live watcher** — server-down resilience but no real-time. Defeats observability use case.

## References

- `docs/FINDINGS-2026-05-02.md` — empirical analysis trigger
- `docs/observed-claude-code-payloads.md` — Sonnet 4.6 schema reality verification
- `docs/SPIKE-RESULTS-2026-05-02.md` — chokidar latency + inotify drop empirical
- `sprints/plan_sprint_8D.md` — 8-task implementation plan
- `sprints/end_sprint_8D.md` + `end_sprint_8E.md` — execution outcomes
- ADR-010 (two-tier watcher), ADR-011 (byte-offset cursors)
