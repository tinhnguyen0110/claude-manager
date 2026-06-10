# Glossary

Single source of truth for cross-sprint terminology. Every term used in plans, dispatches, code, or docs must appear here with its canonical name + aliases + where defined.

When a new term enters a sprint plan, it MUST land in this glossary in the same commit.

## Why this exists

Past bugs traced to terminology drift across sprints:
- Sprint 4 bug 5: `scope=user` (OpenAPI) vs `scope=global` (reader/writer) — different abstractions for the same concept across sprints
- Sprint 4 bug 4: `HookAckBody` shape divergence — OpenAPI said `{recorded}`, dispatch said `{received, recordedAt}`
- Multiple "scope" overloads (settings scope, hook scope, provider scope) — same word, different enums

This document forces alignment.

---

## Terms

### `scope`

**Multiple meanings — disambiguate by context.** All three are legitimate; they describe different containers.

#### Settings scope (`SettingsScope`)
- **Canonical (public API):** `'user' | 'project' | 'local'`
- **Legacy alias (internal):** `'global' = 'user'` — reader/writer accept both, `'user'` is canonical for new code
- **Where defined:** `packages/server/src/settings/reader.ts` (`SettingsScope` type), `packages/contracts/openapi.yaml` (`Scope` enum)
- **Maps to filesystem:**
  - `'user'` / `'global'` → `~/.claude/settings.json`
  - `'project'` → `<cwd>/.claude/settings.json`
  - `'local'` → `<cwd>/.claude/settings.local.json`
- **Sprint introduced:** Sprint 3 (reader/writer) + Sprint 2 (OpenAPI Scope enum) — alias unified Sprint 4

#### Hook scope (`HookScope`)
- **Canonical:** `'global' | 'project' | 'session'`
- **Where defined:** `packages/server/src/db/schema.ts` (`hook_instances.scope`), spec §4
- **Distinct from settings scope** — `'session'` is hook-only; hook receivers don't have `'local'` or `'user'` analogs

#### Provider scope (`ProviderScope`)
- **Canonical:** `'global' | 'project'`
- **Where defined:** `packages/contracts/src/schemas/providers.ts`, `provider_profiles.scope` column
- **No `'session'` or `'local'`** — providers don't have those analogs

### `decision`

#### Hook decision (`HookDecision`)
- **Canonical shape:** `{ decision: 'allow' | 'block' | 'inject', reason?: string, context?: string }`
- **Where defined:** `packages/contracts/src/schemas/hooks.ts`, OpenAPI `HookDecision` schema
- **Returned by:** `pre-tool-use` and `permission` hook receivers
- **Rule engine v1 (Sprint 25):** evaluates conditions to produce decisions
- **Sprint 4 stub:** all decisions return `'allow'` until rule engine ships

### `envelope`

#### Response envelope
- **Canonical shape:**
  - **2xx:** `{ success: true, data: <payload>, warning?: string }`
  - **4xx/5xx:** `{ success: false, error: { code, message, ...details } }`
- **Where defined:** `packages/contracts/src/schemas/_envelope.ts`, OpenAPI `Envelope` and `ErrorEnvelope`
- **Error codes (canonical):** `bad_request | unauthorized | forbidden | not_found | validation_failed | rate_limited | internal | hook_payload_invalid | settings_locked | provider_active | unsafe_key`
- **Gate 1 (CLAUDE.md §3.6) mandates this shape on every endpoint.**

#### Hook ack envelope (`HookAckBody`)
- **Canonical shape:** `{ received: true, recordedAt: number /* unix-ms */, eventId?: number }`
- **Where defined:** `packages/contracts/src/schemas/_envelope.ts`
- **Distinct from generic Envelope** — hook receivers always return `{success: true, data: <HookAckBody>}` (decision-returning hooks return `{success: true, data: <HookDecision>}` instead)
- **Spec drift fixed Sprint 4:** OpenAPI was `{recorded}`, impl was `{received, recordedAt}` — unified to `{received, recordedAt, eventId?}`

### `tier`

#### Hook tier (`HookTier`)
- **Canonical:** `'critical' | 'tracing' | 'inline'`
- **Where defined:** spec §5, `hook_definitions.tier` column
- **Semantic meaning:**
  - `critical` — local script, blocks dangerous ops, runs even when CCM is down
  - `tracing` — HTTP-via-thin-proxy, fail-safe (`|| true`)
  - `inline` — one-liner in settings.json
- **ADR-003 fail-safe:** tracing tier hooks must never block Claude Code session

### `unsafe_key`

- **Definition:** an object key that is also a `Object.prototype` member (`__proto__`, `valueOf`, `toString`, `hasOwnProperty`, `constructor`, `isPrototypeOf`, `propertyIsEnumerable`, `toLocaleString`)
- **Where rejected:** 4 layers — reader pre-scan, reader post-parse walk, validate middleware, writer validateUpdate
- **Error code:** `'unsafe_key'` in envelope (NOT `'validation_failed'`)
- **Sprint context:** Sprint 3 found 3 distinct prototype-pollution bugs; Sprint 4 added 4th defense layer
- **ADR-007 exception:** the only documented exception to "preserve all unknown keys"

### `event` (database)

- **Canonical shape:** row in `events` table with `{id, session_id?, event_type, payload, created_at}`
- **Where defined:** spec §4 events table, `packages/server/src/db/schema.ts`
- **`event_type` values include:** `session_started`, `session_ended`, `task_created`, `task_completed`, `tool_call`, `pre_tool_use`, `user_prompt`, `post_compact`, `permission_check`, `hook_telemetry`, `settings.changed`, `dropped` (SSE backpressure synthetic), and Sprint 25+ rule engine events
- **`events.id` is monotonic AUTOINCREMENT** — SSE replay uses `WHERE id > lastSeenId` cursor pattern

### `broadcaster` / `subscriber`

- **Broadcaster:** `packages/server/src/sse/broadcaster.ts` — multi-subscriber pub/sub for SSE
- **Subscriber:** A consumer of broadcaster events (one per SSE connection)
- **Backpressure:** per-subscriber buffer cap 1000 events; drop-oldest + lazy `dropped` event signal
- **NOOP_BROADCASTER:** placeholder used when SSE not needed (test suites that don't exercise streaming)
- **Sprint introduced:** Sprint 4 (T20 placeholder + T23 real impl)

### `tracing` / `telemetry`

- **Hook tracing:** a hook configured to send events to CCM (tier=tracing). Distinct from rule-engine evaluation.
- **Hook telemetry:** the `events.id` row written per hook invocation with `{hook_name, latency_ms, status: 'ok'|'error'|'timeout'}`
- **Used for:** Sprint 9 health pills (`ok`/`slow`/`warn`/`off`), Sprint 24 analytics

### `ADR-N`

- **ADR-001:** SQLite over PostgreSQL (v1)
- **ADR-002:** Thin proxy hooks (no logic in scripts)
- **ADR-003:** Fail-safe everything (tracing hooks never block, server-down doesn't break Claude Code)
- **ADR-004:** settings.json as single source of truth (no hidden config store)
- **ADR-005:** Rule engine schema-ready from v1 (`condition_schema` placeholder)
- **ADR-006:** CLI-first distribution (plugin can't start external server)
- **ADR-007:** Unknown keys preservation in settings.json (with `__proto__` exception)
- **ADR-008:** Provider profiles as first-class feature
- **Where defined:** `guilds/guilds.md` §14

### `mountXxxRoutes(app)` pattern

- **Convention:** Hono routes are exported as `mountXxxRoutes(app: Hono, opts?): void` from `packages/server/src/routes/<name>.ts`
- **Established Sprint 4 (T20)** — `app.ts` `createApp()` calls each `mount...` in order
- **Use for any new route module.** Don't invent a different pattern.

### `*.bun.test.ts`

- **Convention:** test files that run under Bun's native test runner instead of Vitest
- **Why:** `bun:sqlite`, real `fs.watch`, atomic file rename — Vitest's Node pool can't run these
- **Suffix triggers:** vitest config excludes `*.bun.test.ts`; new `test:bun` script bridges
- **Established:** Sprint 2 (T12 db tests), extended Sprint 3 (settings IO), Sprint 4 (route integration tests)

### `kickoff`

- **Definition:** architect process before dispatching a sprint per CLAUDE.md §3.3a
- **NOT the same as sprint plan** — plan is the draft baseline; kickoff is the refresh against current reality
- **Output:** `## Kickoff — YYYY-MM-DD` section appended to `plan_sprint_X.md` + commit
- **Established:** post-Sprint 4 retrospective

### `dispatch`

- **Definition:** the message architect sends to a teammate to start a task per CLAUDE.md §3.3b
- **Required sections:** Context, Scope (IN/OUT), Defensive cases, Dependencies, Exports, Verification, Idle behavior
- **Distinct from plan_sprint_X.md** — dispatches are ephemeral chat messages, not committed files. The kickoff section in the plan documents what was dispatched at high level.

### `gate`

- **Definition:** quality checks per CLAUDE.md §3.6 that block sprint commits
- **Three tiers:** Gate 1 (API), Gate 2 (Function), Gate 3 (Sprint)
- **Each gate has a checklist** — architect ticks boxes before commit. Any unchecked box = commit BLOCKED.

### `reactive sprint` / `A/B/C suffix`

- **Definition:** post-commit fix that's same theme as a recent sprint (10-200 lines, 1-3 tasks)
- **Naming:** `Sprint 5A`, `Sprint 5B`, etc. — letter suffixes share theme with parent Sprint N
- **Distinct from:** quick fix (<10 lines, no docs) and full sprint (3-6 tasks, new theme)
- **Established:** CLAUDE.md §3.4b

### `pre-scaffolding`

- **Definition:** tester writing test infrastructure (harnesses, fixtures, helpers, todo stubs) in parallel with backend gating work
- **Why default:** caught real bugs in Sprints 2, 3, 4 BEFORE backend signaled completion
- **Pattern:** tester anticipates exports from dispatch descriptions; small adjustments at fill-in time

---

## Adding a new term

When you introduce a new term in any plan, dispatch, or code change:

1. Add it to this glossary in the same commit
2. Document: canonical name, aliases (if any), where defined (file + line if specific), sprint introduced
3. If it overloads an existing term, list both with disambiguation
4. Cross-link to relevant ADRs / spec sections

Stale glossary entries are worse than missing ones. If a term changes meaning, update its entry. If a term is removed, mark it deprecated rather than deleting (keeps git blame meaningful).
