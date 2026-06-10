# ADR-013 — Reference graph MVP (Sprint 35)

**Date:** 2026-05-03
**Status:** Accepted (MVP — schema may extend in 35B-E as panel/scanner/backfill surface needs)
**Sprint:** 35

## Context

CCM ships six entity managers (agents, skills, MCP servers, plugins, status line configs, rules) and an upcoming hook executor. Today the user can create or delete any entity without seeing what else depends on it — deleting a skill referenced by three agents leaves dangling references that silently break those agents at the next Claude Code session start.

Competitor `dustinlacewell/claude-config-manager` ships a reference graph as one of its strongest UX wins: a "Used by" panel on every entity detail and a blast-radius confirm modal before any delete. Sprint 35 introduces the same primitive in CCM, scoped to schema + extractors + store + API; FE consumers (Used-by panel, blast-radius modal, broken-ref scanner) ship in 35B/C/D following the established schema-MVP cadence (Sprints 25/27/28/29/30).

## Decision

### Schema

```sql
CREATE TABLE refs (
  id           TEXT PRIMARY KEY,
  from_kind    TEXT NOT NULL,
  from_id      TEXT NOT NULL,
  to_kind      TEXT NOT NULL,
  to_id        TEXT NOT NULL,
  link_type    TEXT NOT NULL,
  created_at   INTEGER NOT NULL
);
CREATE INDEX idx_refs_to    ON refs(to_kind, to_id);
CREATE INDEX idx_refs_from  ON refs(from_kind, from_id);
CREATE UNIQUE INDEX uq_refs ON refs(from_kind, from_id, to_kind, to_id, link_type);
```

(Drizzle table named `references` in TS, mapped to physical table `refs` to avoid SQL reserved-word collisions on some SQLite drivers.)

### Kind enum

`agent | skill | mcp | plugin | status-line | rule | hook`

Open set in code (TypeScript union) but closed set at the API boundary (Zod enum). Adding a new kind is a deliberate code change, not a runtime extension.

### Link-type taxonomy (MVP)

| link_type             | Edge meaning                                           |
| --------------------- | ------------------------------------------------------ |
| `uses-skill`          | Agent references skill via `tools` array               |
| `uses-mcp`            | Agent or plugin references MCP server                  |
| `uses-agent`          | Agent references another agent in instructions        |
| `uses-rule`           | Hook references rule (when hook engine wires Sprint 25)|
| `triggers-hook`       | Rule action triggers a hook                            |
| `refers-file`         | Skill or status-line refers to a script path on disk   |
| `installed-by-plugin` | MCP server installed via plugin                        |
| `provides-agent`      | Plugin provides an agent definition                    |
| `provides-skill`      | Plugin provides a skill definition                    |
| `provides-hook`       | Plugin provides a hook definition                     |

### Extraction model

- **Pure functions** per kind: `extractXRefs(entity) → Reference[]` (minus id+timestamp). No I/O, no DB, no clock — trivially testable.
- **Defensive**: malformed entity → return `[]`, never throw. Reference extraction MUST NOT block the entity read flow.
- **Lazy population (MVP)**: refs are written when an entity is read or saved. Eager backfill across all existing entities defers to Sprint 35E (avoids a long boot-time pass; lazy is sufficient until the panel needs guaranteed coverage).

### Store API

```ts
replaceRefsForEntity(db, fromKind, fromId, refs)
  // TRANSACTIONAL: delete existing refs FROM (fromKind, fromId), insert new
  // Partial failure leaves consistent old state, not half-deleted

getRefsTo(db, toKind, toId, {limit, offset})    // reverse query — what uses X?
getRefsFrom(db, fromKind, fromId, {limit, offset})  // forward query — what does X use?
getAllBroken(db)  // STUB returning [] for MVP; full impl in Sprint 35D
```

### Endpoint

`GET /api/references?to_kind=&to_id=&limit=&offset=` — reverse refs (default consumer: Used-by panel)
`GET /api/references?from_kind=&from_id=&limit=&offset=` — forward refs (default consumer: dependency-impact tooltip)

Validation: 422 on missing kind+id pair, 422 on unknown kind enum, 200 with `{success, data:{items, total}}`. Pagination defaults: limit 100, offset 0. Indexed on both query directions so neither is a full-table-scan.

### Out of scope

- **FE consumers** (Used-by panel = 35B, blast-radius modal = 35C, broken-ref scanner = 35D)
- **Eager backfill** (35E — lazy population is enough for MVP UX since users see refs when they open an entity panel)
- **Hook entity extractor** (hooks live inside settings.json, not a standalone artifact — defer to 35B+ when panel needs them)
- **Graph traversal** (e.g. transitive "skill X is used by agent Y which is provided by plugin Z" — 2nd-order edges) — punt until panel surfaces a need
- **Reference weights / criticality** — every edge equal-weight for MVP

## Consequences

### Positive

- **Type-safe edges** — discriminated link_type + Zod enforces shape at compile + runtime.
- **Pure-function extractors** — testable without DB, no I/O contention; same primitive reusable for static analysis (lint mode "this delete will break N entities").
- **Indexed both directions** — `getRefsTo` and `getRefsFrom` both <10ms even at thousands of edges.
- **Transactional replace** — no half-deleted state on extractor change; entity edit either fully reflects new refs or rolls back.
- **Broken refs as first-class data** — recording refs to non-existent targets means the future scanner has zero false negatives (it just queries existing rows; it never re-extracts).

### Negative / Risks

- **Lazy population gap**: an entity that hasn't been opened/saved since 35 ships will have zero rows in `refs` even if it really has dependencies. Mitigation: 35E backfill OR 35B "Used by" panel triggers extraction-on-read for the requested entity if rows are zero.
- **Substring matching for `uses-agent`**: agent-name match in instructions text uses naive contains-check. False positive if an agent name is a substring of unrelated text. Acceptable for MVP; Sprint 35B may add boundary detection.
- **No referential integrity at DB level**: SQLite FK off by default in CCM; `to_id` not enforced to exist. Deliberate — broken refs are useful data, not errors.
- **`refs` table grows unboundedly**: ~10 edges per entity × 1000 entities = 10k rows. Manageable. Add cleanup-on-entity-delete in Sprint 35E if observed bloat.

## Performance budget

- Single `getRefsTo` call: <10ms at 10k row baseline (indexed).
- Single extractor call: <1ms (pure function, no I/O).
- `replaceRefsForEntity` for an agent with 5 refs: <5ms (single tx, ≤6 rows touched).

## Sprint 35B/C/D/E handoff

- **35B (FE Used-by panel)**: universal `<UsedByPanel toKind={k} toId={id} />` component. Renders rows from `/api/references?to_kind=k&to_id=id` as cards (entity name + kind + link_type label). Empty state: "Nothing uses this yet". Calls extractor-on-demand if zero rows AND entity has been edited since last extraction (timestamp comparison).
- **35C (FE blast-radius modal)**: pre-delete intercept on every entity manager — query reverse refs; if non-empty, modal lists affected entities + requires explicit confirm. Esc cancels.
- **35D (BE broken-ref scanner)**: implement `getAllBroken()` — for each ref, check if `to_id` exists in the corresponding entity manager. Surface as dashboard warning panel with "fix or delete" CTA per entity.
- **35E (BE eager backfill)**: boot-time pass that re-runs extractors on every entity to populate `refs` table fresh. One-shot migration baked into a release; not a recurring cost.

## References

- `packages/server/src/references/types.ts` — schema
- `packages/server/src/references/extractors.ts` — 6 pure extraction functions
- `packages/server/src/references/store.ts` — replace + query API
- `packages/server/src/routes/references.ts` — REST surface
- `packages/server/src/db/migrations/0007_references.sql` — migration
- `packages/server/test/integration/references-store.bun.test.ts` — round-trip + transaction tests
- `sprints/plan_sprint_35.md` — sprint plan
- `dustinlacewell/claude-config-manager` — competitor reference graph (UX inspiration)
