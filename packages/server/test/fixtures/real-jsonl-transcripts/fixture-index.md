# Real JSONL Transcript Fixtures — Sprint 8D Tracing Module

**Captured:** 2026-05-02
**Captured by:** tester (Sprint 8D Task 1, shift-left Phase 0)
**Purpose:** Real-fixture corpus for Sprint 8D parser/watcher/sync tests. Each line is a verbatim record from a real Claude Code session, preserving every field shape the parser must handle in production.

## Sanitization policy

- **Replaced:** envelope-level `.cwd` paths only — `/home/watercry/` → `/home/dev/`.
- **NOT replaced:** in-content paths (e.g. inside `tool_use.input.command`, Read tool inputs/outputs, assistant text). Those are legitimate test data — the parser must handle them as-is.
- **Verified:** every line is valid JSON post-sanitization (`while read line; do echo "$line" | jq . > /dev/null; done`).

## Defensive coverage matrix

| Fixture                                                    | Large-line >10KB | Subagent companion | TodoWrite tool_use | PostCompact (compact_boundary) | Multi-iteration usage |
| ---------------------------------------------------------- | ---------------- | ------------------ | ------------------ | ------------------------------ | --------------------- |
| `large-line-bash-stress.jsonl`                             | ✅ (34,612)      | —                  | —                  | —                              | —                     |
| `subagent-parent-team-spawn.jsonl` + `53d343d9-subagents/` | —                | ✅                 | —                  | —                              | —                     |
| `todowrite-tool-use.jsonl`                                 | —                | —                  | ✅ (4 entries)     | —                              | —                     |
| `postcompact-boundary.jsonl`                               | ✅ (18,813)      | —                  | —                  | ✅ (manual trigger)            | —                     |
| `multi-iteration-usage.jsonl`                              | ✅ (40,633)      | —                  | —                  | —                              | ✅ (iter_len=3)       |

All five categories represented. Three fixtures incidentally also have lines >10KB beyond the dedicated stress fixture — useful for parser robustness but not the primary coverage claim per fixture.

---

## Fixtures

### large-line-bash-stress.jsonl

- source: `~/.claude/projects/-home-watercry-Disk-C-Data-Tinhdev-ClaudeManager/7dc0e1c3-fc86-44f4-8b0b-23ecc152bfe3.jsonl`
- captured: 2026-05-02
- line count: 37
- file size: 130 KB
- max line: 34,612 chars
- covers: **large-line**
- notable: assistant `tool_use` entries with very long Bash commands and Read tool results that produce single JSONL lines well over 10 KB. Parser must stream-decode without buffering the whole file or assuming line size bounds.

### subagent-parent-team-spawn.jsonl + 53d343d9-subagents/agent-ab97a5d0798bcc8a5.jsonl

- source (parent): `~/.claude/projects/-home-watercry-Disk-C-Data-Tinhdev-ClaudeManager/53d343d9-df39-4632-94de-9e862c42a525.jsonl`
- source (companion): `~/.claude/projects/-home-watercry-Disk-C-Data-Tinhdev-ClaudeManager/53d343d9-df39-4632-94de-9e862c42a525/subagents/agent-ab97a5d0798bcc8a5.jsonl`
- captured: 2026-05-02
- line count: 60 (parent) + 2 (companion)
- file size: 68 KB (parent) + 3.5 KB (companion)
- covers: **subagent companion file pattern**
- notable: parent transcript invokes a subagent via `Agent` tool_use; subagent's transcript lives in companion `.jsonl` under sibling `subagents/agent-<id>.jsonl` directory. Parser/watcher must discover and link these companions to their parent session by directory convention. Companion has corresponding `agent-<id>.meta.json` upstream (not committed — meta is parser-derivable from companion's first line).

### todowrite-tool-use.jsonl

- source: `~/.claude/projects/-home-watercry-Disk-C-Data-Tinhdev-DevCrew-devcrew-backend/bc2c0eb1-18c9-4e11-b452-e17734224845.jsonl`
- captured: 2026-05-02
- line count: 45
- file size: 54 KB
- covers: **TodoWrite tool_use** (plan extraction reference)
- notable: **cross-project source** — TodoWrite is a vanilla Claude Code tool but no ClaudeManager session ever invoked it (this team uses TaskCreate/TaskUpdate harness tasks instead). Pulled from sibling DevCrew project per architect approval (Option A blocker resolution, 2026-05-02). 4 distinct TodoWrite tool_use entries, each with `input.todos` array of 7 items including evolving status (`pending`/`in_progress`/`completed`). Demonstrates the canonical plan-snapshot shape parser will extract for the Plans Viewer.

### postcompact-boundary.jsonl

- source: `~/.claude/projects/-home-watercry-Disk-C-Data-Tinhdev-ClaudeManager/8a76475a-84ca-4d54-8ee2-756eb3345a57.jsonl` (lines 1–40 slice)
- captured: 2026-05-02
- line count: 40
- file size: 101 KB
- covers: **PostCompact compact_boundary** + (incidentally) large-line
- notable: **slice fixture, not full transcript** — full source is 3.2 MB; sliced to first 40 lines because the compact_boundary is the file's first record (resumed-from-compact pattern). Slice preserves: the `system`/`compact_boundary` line with full `compactMetadata` (`trigger:"manual"`, `preTokens:238`, `preCompactDiscoveredTools:[…]`), the post-compact resumption assistant+user+attachment+tool_result chain. Parser must (a) recognize the boundary, (b) handle a transcript that begins on a system entry rather than the usual user prompt, (c) preserve `compactMetadata` for the Sessions Viewer / analytics.

### multi-iteration-usage.jsonl

- source: `~/.claude/projects/-home-watercry-Disk-C-Data-Tinhdev-ClaudeManager/c1edd61f-14cc-4a5e-a34d-fbcbc943bb68.jsonl`
- captured: 2026-05-02
- line count: 167
- file size: 546 KB
- max line: 40,633 chars
- covers: **multi-iteration `usage.iterations[]`** (analytics reference) + (incidentally) large-line
- notable: assistant entries with `message.usage.iterations` array of length 3, exposing per-iteration cache_creation/cache_read/input/output token splits used by the analytics rollup. Largest fixture in the corpus — kept whole because slicing would risk losing the multi-iteration line, and 546 KB is below the 1 MB-per-fixture concern threshold.

---

## Subdirectory layout

```
real-jsonl-transcripts/
├── fixture-index.md              ← this file
├── large-line-bash-stress.jsonl
├── multi-iteration-usage.jsonl
├── postcompact-boundary.jsonl
├── subagent-parent-team-spawn.jsonl
├── todowrite-tool-use.jsonl
└── 53d343d9-subagents/
    └── agent-ab97a5d0798bcc8a5.jsonl
```

The subagent companion sits in `53d343d9-subagents/` to mirror the upstream `~/.claude/projects/<encoded>/<sessionId>/subagents/` layout convention (with the parent's session UUID as the directory prefix). Watcher/parser tests can verify discovery against this exact shape.

## Total corpus

- **6 files** (5 distinct fixtures + 1 subagent companion)
- **926 KB** total
- **351 lines** total
- **0 invalid** lines (every line parses as JSON)

## Refresh policy

These fixtures are immutable snapshots of real upstream transcripts as of 2026-05-02. If Claude Code's JSONL schema evolves, capture fresh fixtures via the same procedure and add a new dated subdirectory rather than mutating existing files — Sprint 8C's lesson (synthetic-fixture drift) applies.
