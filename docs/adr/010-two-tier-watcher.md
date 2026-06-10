# ADR-010: Two-tier watcher (chokidar passive + per-file fs.watch active)

**Status:** Accepted
**Date:** 2026-05-03 (Sprint 8D T5)
**Related:** ADR-009 (JSONL canonical), ADR-011 (byte-offset cursors)

## Context

ccm watches `~/.claude/projects/**/*.jsonl` for live session updates. Real user has 2616 JSONL files (39 active sessions, ~2577 historical/ended sessions).

Naïve approach: one chokidar watcher with depth recursive. Problem: 99% of files are ended sessions that never change again — chokidar tracks them anyway, wasting inotify watches (Linux limit: 8192 default).

## Decision

**Two-tier watcher:**

### Tier 1: Active watcher (per-file `fs.watch`)
- Currently-active session files (mtime within last 5 minutes)
- Per-file `fs.watch(path, { persistent: true })` — lower latency than chokidar's recursive scan
- Promote on file event, demote after 5min inactivity (sweep every 30s)
- Typically 1-3 active files at any moment

### Tier 2: Passive watcher (chokidar recursive)
- All files under `~/.claude/projects/`
- chokidar recursive watch with `depth: 3, usePolling: false, ignoreInitial: true, awaitWriteFinish: false`
- Detects ANY .jsonl change globally
- Promotes file to tier 1 on event

### Promotion rules
- File event arrives → update `lastEventAt`
- Sweep every 30s: if `now - lastEventAt < 5min` → tier `active`; else `passive`
- Wiring code in `tracing/watcher/index.ts` reacts to evaluate() output

## Consequences

### Positive
- Resource efficient: tier 1 has 1-3 active fs.watch handles vs 2613 chokidar entries
- Active sessions get sub-100ms latency (per-file fs.watch)
- Passive sessions still detected (resume after long pause works)
- No inotify watch limit concerns for typical usage

### Negative
- Implementation complexity (4 sub-modules: chokidar-passive, tier1-active, promotion-rules, subagent-walker)
- Sub-200ms latency is theoretical — see "Empirical caveat" below

### Empirical caveat (T2 spike + T8 verification)
On Linux, both fs.watch (per-file) AND chokidar (recursive) use native inotify under the hood. Latency benefit of tier1 over tier2 is **near-zero** for local files (both p99 = 1ms per T2 spike).

The two-tier split's REAL benefit is **inotify watch handle accounting**, not latency:
- Tier 1: ~3 handles
- Tier 2: ~2613 handles via chokidar's directory-level watching (chokidar batches via parent dir watches, doesn't allocate per-file)

If chokidar handle accounting turns out fine in production (no ENOSPC errors), the two-tier split could be SIMPLIFIED to single-tier chokidar in a future sprint. Investigate during dogfood.

## Implementation

- `packages/server/src/tracing/watcher/chokidar-passive.ts` — recursive watch
- `packages/server/src/tracing/watcher/tier1-active.ts` — per-file fs.watch
- `packages/server/src/tracing/watcher/promotion-rules.ts` — 5-min window state machine
- `packages/server/src/tracing/watcher/subagent-walker.ts` — discover companion files
- `packages/server/src/tracing/watcher/index.ts` — wiring (50ms debounce per-path)

## Alternatives considered

1. **Single chokidar watcher (no tiers)** — simpler. May work fine; deferred decision pending dogfood data on inotify handle usage.
2. **Polling-only (no inotify)** — simpler cross-platform but high latency (200ms+ p99 per T2 spike).
3. **Per-session subscription model** — dashboard tells server which sessions to watch. Complex coordination; rejected as over-engineered for solo-user dev tool.

## References

- `docs/SPIKE-RESULTS-2026-05-02.md` — T2 chokidar latency + inotify drop measurements
- `sprints/plan_sprint_8D.md` T5 task — implementation plan
- ADR-009 (JSONL canonical) — why this watcher exists at all
