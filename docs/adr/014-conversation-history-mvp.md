# ADR-014 — Conversation history MVP (Sprint 36)

**Date:** 2026-05-03
**Status:** Accepted (MVP — schema may extend in 36B-D as UI/search/cross-link surface needs)
**Sprint:** 36

## Context

CCM ingests Claude Code session events into its DB for live observability (Screen 2 Live View, Screen 3 Timeline — Sprint 8D). But it does NOT surface the persisted JSONL transcripts at `~/.claude/projects/{encoded}/*.jsonl` for human reading. Users wanting to "search past chats" have to leave CCM.

Competitor `dustinlacewell/claude-config-manager` proves this is a valuable surface. Sprint 36 introduces a parser + project encoder + 2 endpoints; FE Screen 20, FTS5 search, and session cross-link defer to 36B/C/D following the established schema-MVP cadence (Sprints 25→35).

## Decision

### Two-layer architecture

- **Existing tracing path** (Sprint 8D, `packages/server/src/tracing/transcript/`): parses JSONL events for DB ingestion (sessions, tasks, tool_calls). Optimized for write-once event extraction.
- **New conversations path** (Sprint 36, `packages/server/src/conversations/`): parses JSONL messages for human reading. Optimized for streaming render of role-styled bubbles.

Same input file, different output shape. Deliberate decoupling — tracing's event schema is internal to CCM's observability; the conversations parser exposes a stable user-facing message contract that can survive Claude Code format drift.

### Schema-drift tolerance contract (CRITICAL)

Claude Code's JSONL format MAY change between versions. Parser MUST:

1. **Skip malformed JSON lines**: `JSON.parse` failure → `console.warn(line, error)` + continue. NEVER throw.
2. **Coerce unknown roles**: any `role` not in `['user', 'assistant', 'system', 'tool']` → `'unknown'`. NEVER throw.
3. **Tolerate missing fields**: optional fields (`model`, `tokenInput`, `tokenOutput`, `tools`) silently default to `undefined`.
4. **Tolerate extra fields**: don't strip; preserve in `content` if needed via JSON-encoded fallback rendering at the FE layer.

This contract means: a malformed line never crashes a transcript view. A new Claude Code version's added field never breaks parsing. The cost: some content may render as "unknown" until parser is updated; acceptable trade vs. CCM crashing on user data.

### Path traversal hardening (TWO layers, defense-in-depth)

`/api/conversations/:project/:id` accepts user-controlled input that becomes a filesystem path. Hardening:

1. **Regex check**: `project` and `id` MUST match `/^[A-Za-z0-9_-]+$/` else 422. Single-character mismatch (dot, slash, null byte) rejects.
2. **Canonicalization check**: after regex, build the absolute path via `path.resolve(homeDir, '.claude/projects', project, id + '.jsonl')` AND assert `finalPath.startsWith(homeDir + '/.claude/projects/')`. If false → 422. This catches anything the regex missed (symlink escape, encoded slashes, future filesystem quirks).

Two layers because regex alone has been bypass-history; canonicalization alone may miss subtle cases. Both together: belt-and-suspenders.

### Streaming + summary

- **Full transcript** (`getConversation`): line-by-line stream via `Bun.file().stream()`. 100MB file should NOT load into memory.
- **Summary** (`summarizeConversation`): `fs.stat` for size + first/last line for timestamps + line count via stream. AVOID full parse — summary endpoint is hot path (called per-row in list view).

### Project encoder (reusable utility)

Claude Code maps absolute paths to project directory names via `path.replace(/[/\\:]/g, '-')`. The encoder lives in `conversations/project-encoder.ts` as pure functions for reuse by future tools (e.g. hooks reading other Claude data, session correlation in 36D).

`decodeProjectPath` is best-effort — `'_'` is ambiguous between literal underscore and slash. Returns `null` for ambiguity rather than guessing.

### Out of scope

- **Screen 20 FE** (Sprint 36B): list + viewer with role-styled bubbles
- **FTS5 search index** (Sprint 36C): full-text search across all conversations
- **Session ↔ Conversation cross-link** (Sprint 36D): correlate by sessionId
- **Cost estimate per message**: defer (Sprint 24C cost mapping is at session level)
- **Editing conversations**: never. Read-only.
- **Deleting conversations**: never. CCM doesn't manage Claude's data lifecycle.

## Consequences

### Positive

- **Past + present in one tool**: CCM's existing live observability + this past-conversation viewer = full visibility surface
- **Reusable encoder**: future tools (hooks, session correlation, log scrubbing) get the encoder for free
- **Defense-in-depth path safety**: two independent rejection layers; auditable
- **Schema-drift tolerant**: parser survives Claude Code version bumps; degrades gracefully (renders unknown role bubble) rather than crashing
- **Streaming-first**: no memory ceiling on transcript size

### Negative / Risks

- **Best-effort decode is ambiguous**: `decodeProjectPath` can't reverse encode losslessly when path contained literal underscores. Mitigation: always store/use ENCODED form internally; only decode for display
- **No write surface**: users can't fix malformed lines, can't merge conversations. Deliberate — read-only is safer
- **FTS5 absent at MVP**: list + transcript viewer in 36B will only support project filter + date scroll until 36C ships search
- **No streaming for summary in `listConversations`**: summarizing N files in a project means N file reads. For 1000-conversation projects this could be slow; if observed, add caching or a `summaries` cache table in 36B

## Performance budget

- `summarizeConversation`: <50ms even for 100MB file (stat + first/last line read only)
- `streamConversation`: throughput-bound (disk read), no memory growth
- `listConversations` for 100-conversation project: <500ms (100 × 50ms summaries; parallelize if observed slow)
- Path traversal check: <1µs (regex + string startsWith)

## Sprint 36B/C/D handoff

- **36B (FE Screen 20)**: list view (project picker + date sort) + viewer with role-styled bubbles (markdown rendering reused from Sprint 18). Empty state + error state.
- **36C (FTS5 search)**: SQLite FTS5 virtual table over message content; nightly index build (or on-demand); `GET /api/conversations/search?q=...` endpoint + search UI in Screen 20.
- **36D (Session cross-link)**: from any session in CCM's `sessions` table, find matching JSONL via session.id correlation; surface "View original conversation" link in session detail panel (Screen 4). Bidirectional: from Screen 20, "View live observability" link if session is alive in CCM DB.

## References

- `packages/server/src/conversations/types.ts` — Reference + tolerant Zod schemas
- `packages/server/src/conversations/project-encoder.ts` — encode/decode utility
- `packages/server/src/conversations/parser.ts` — streaming + summary
- `packages/server/src/conversations/store.ts` — list + by-id
- `packages/server/src/routes/conversations.ts` — REST surface with path-traversal hardening
- `packages/server/src/tracing/transcript/` — existing event-extraction parser (Sprint 8D, decoupled from this)
- `~/.claude/projects/` — Claude Code's persistent JSONL storage
- `sprints/plan_sprint_36.md` — sprint plan
- `dustinlacewell/claude-config-manager` — competitor JSONL viewer (UX inspiration)
