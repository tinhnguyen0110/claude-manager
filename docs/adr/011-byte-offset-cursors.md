# ADR-011: Byte-offset cursors for incremental JSONL parsing

**Status:** Accepted
**Date:** 2026-05-03 (Sprint 8D T3 + T4)
**Related:** ADR-009 (JSONL canonical), ADR-010 (two-tier watcher)

## Context

JSONL parser must process file changes incrementally — never re-parse from line 0 on every event. Need cursor that survives:
- Server restart (persisted in DB)
- File rotation (Claude Code may rotate transcripts)
- Mid-line writes (chokidar fires before line is `\n`-terminated)
- Burst writes (1000 events coalesce to 1 chokidar event per T2 SPIKE)

## Decision

**Byte-offset cursors** stored in `file_cursors` table:

```sql
CREATE TABLE file_cursors (
  jsonl_path TEXT PRIMARY KEY,
  byte_offset INTEGER NOT NULL DEFAULT 0,
  last_uuid TEXT,                      -- integrity check (verify line at offset)
  parsed_lines_count INTEGER NOT NULL DEFAULT 0,
  last_seen_size INTEGER,              -- for rotation detection (curr < this → reset)
  updated_at INTEGER NOT NULL
);
```

Algorithm per file event:
1. **Stat first:** `currentSize < lastSeenSize` → file truncated/rotated → reset cursor to 0, full reparse
2. **Read-to-EOF:** seek to `byteOffset`, read all bytes from there to current end (NEVER assume 1 event = 1 line — burst writes coalesce)
3. **Parse line-by-line:** scan for `\n` byte (0x0A), each complete line goes to parser
4. **Buffer partial line:** if EOF without `\n`, leave cursor at start of incomplete line; next event resumes from same offset
5. **Update cursor:** byte position AFTER last successfully-parsed line

## Consequences

### Positive
- O(1) seek vs UUID-based lookup (which would require parsing every line)
- Survives partial writes (chokidar fires before line complete)
- Survives file rotation (size shrink detection)
- Survives malformed lines (skip + record error, don't advance past partial)
- UTF-8 safe (Buffer ops, not String char ops; .toString('utf-8') only at parse stage)

### Negative
- `byte_offset` is brittle to manual file edits — if user edits transcript with text editor, byte positions shift, cursor becomes wrong reference
  - Mitigation: `last_uuid` integrity check (verify line at offset matches expected UUID)
  - In practice: users never edit transcripts manually; Claude Code is sole writer
- Requires explicit rotation detection (vs UUID-based lookup which would just find the UUID)

## Implementation

- Schema: `packages/server/src/db/schema.ts` `fileCursors` table
- Migration: `packages/server/src/db/migrations/0001_tracing-cursors.sql`
- Parser: `packages/server/src/tracing/parser/jsonl-incremental.ts`
- Cursor helpers: `packages/server/src/tracing/sync/cursors.ts` (get/getAll/delete)
- Cursor writes: via `applyParseResult` in `packages/server/src/tracing/sync/db-writer.ts` (sync transaction)

## Alternatives considered

1. **UUID-based cursors (last_uuid only)** — requires parsing every line on resume to find UUID. O(N) vs O(1).
2. **Line-number cursors** — same parse cost as UUID; also brittle to mid-file inserts (Claude Code doesn't do this but defensive).
3. **No cursors, full reparse on every event** — works for small files; 18ms × 2613 files = 47s first cold-start measured (acceptable). But every live event would also full-reparse → unacceptable steady-state.
4. **Inotify-only state (in-memory cursor)** — lost on server restart. Requires persisted cursor anyway. No simplification.

## Empirical observations (T2 spike + T8 integration)

- 1000 burst writes → 1 chokidar event (1000:1 coalesce). Read-to-EOF every event REQUIRED, not "next line".
- EOF mid-line buffered correctly: cursor stays at last `\n+1`, next event picks up.
- `parsedLinesCount` tracks delta per incremental run, NOT cumulative total. Field name slightly misleading; consider rename `lastRunLinesCount` in follow-up.
- File rotation reset works: size shrink → cursor zeroed → full reparse.

## References

- `docs/SPIKE-RESULTS-2026-05-02.md` — empirical findings (1000:1 coalesce, EOF, rotation)
- `sprints/plan_sprint_8D.md` T3 + T4 tasks
- `packages/server/test/integration/tracing-pipeline.bun.test.ts` T8 — E2E verification
- ADR-009 (JSONL canonical), ADR-010 (two-tier watcher)
