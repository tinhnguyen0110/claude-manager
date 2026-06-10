# Dev setup

## Prerequisites

- **Bun** ≥ 1.1.0 — primary runtime ([install](https://bun.sh))
- **Node 20+** — only needed for tools that don't have Bun support yet (`.nvmrc` provided)
- **git**
- **Chromium** (auto-installed by Playwright on first `bun run test:e2e`)

## First-time setup

```bash
git clone <repo>
cd ClaudeManager
bun install                   # installs all workspace deps
bunx playwright install chromium  # only if you need E2E locally
bun run typecheck             # confirm setup
bun run test                  # confirm setup
```

`bun install` runs `lefthook install` automatically (via the root `prepare` script), wiring `pre-commit` (format check, typecheck) and `pre-push` (unit + contract tests) hooks.

## Monorepo layout

This is a **Bun workspace** monorepo. Five packages under `packages/`, all TypeScript strict:

```
packages/
├── cli/         @ccm/cli         CLI entry, hook script generator
├── server/      @ccm/server      Hono app, hook receivers, REST, SSE, MCP
├── contracts/   @ccm/contracts   OpenAPI 3.1 spec + Zod validators
├── shared/      @ccm/shared      Cross-package types and utilities
└── dashboard/   @ccm/dashboard   React + Vite + Tailwind dashboard
```

Cross-package imports use path aliases declared in `tsconfig.base.json`:

```ts
import { something } from '@ccm/shared'
import type { HealthResponse } from '@ccm/contracts'
```

## Test commands

| Command | Layer | Tooling |
|---------|-------|---------|
| `bun run test:unit` | Unit | Vitest (per package) |
| `bun run test:integration` | Integration | Vitest + Hono `app.request()` (no mocks, real handlers) |
| `bun run test:contract` | Contract | OpenAPI 3.1 schema + Zod validation |
| `bun run test:e2e` | E2E | Playwright (Chromium) + axe-core a11y |
| `bun run test` | All | Runs all four in parallel via Bun workspaces |

### Mock server (Prism)

The OpenAPI spec at [`packages/contracts/openapi.yaml`](../packages/contracts/openapi.yaml) is bootable as a fully-featured mock server via [Prism](https://github.com/stoplightio/prism). Tester uses this to exercise contract tests **before** the real Hono handlers exist (Sprints 4+):

```bash
# In one terminal — boots prism on http://127.0.0.1:4010
bun run --filter='@ccm/contracts' mock

# In another terminal — smoke check
curl -s http://127.0.0.1:4010/health
# → {"success":true,"data":{"status":"ok","version":"0.1.0","uptimeMs":12345}}

curl -s -X POST http://127.0.0.1:4010/hooks/pre-tool-use \
  -H 'Content-Type: application/json' \
  -d '{"sessionId":"sess_01","toolName":"Bash"}'
# → {"success":true,"data":{"decision":"allow","reason":"passed safety check","context":""}}
```

**When to use:**
- Authoring contract tests in `packages/contracts/src/contract.tests/` against the spec.
- Frontend wiring up dashboard pages before BE routes exist (T14 generated TS client + prism = full happy-path UI dev).
- Spot-checking response shapes when authoring new schemas.

**Limitations:** Prism returns example responses verbatim — it does not persist state across requests. Treat it as a read-only snapshot of the spec.

**Critical rule (per [`CLAUDE.md`](../CLAUDE.md) §3.1):** Integration tests **never mock the database**. Use SQLite `:memory:` or `tmpdir` for isolation. Past incident: mocked integration tests passed but a real-DB migration broke production.

## Useful per-package commands

```bash
# Run only one package's tests
bun run --filter='@ccm/server' test:unit

# Storybook for dashboard primitives
bun run --filter='@ccm/dashboard' storybook

# Boot just the server
bun run --filter='@ccm/server' dev
```

## Sprint workflow

Sprint plans are pre-written under [`sprints/`](../sprints/). The architect dispatches each sprint to the team (backend, frontend, tester) per [`CLAUDE.md`](../CLAUDE.md) §3.1.

To work on a sprint locally:

1. Open `sprints/plan_sprint_X.md` for the active sprint
2. Implement only your role's assigned tasks
3. Run `bun run test` and `bun run typecheck` before signaling done
4. Tester runs full verification (unit → integration → API curl → Chrome UI) per workflow
5. Architect commits + pushes (one commit per sprint, see §3.5)

## Quality Gates (blocking)

Every sprint commit must pass three gates per [`CLAUDE.md`](../CLAUDE.md) §3.6:

- **Gate 1 (API)** — schema, integration tests, rate limits, auth, REST status codes
- **Gate 2 (Function)** — unit tests, edge cases, error paths, types complete
- **Gate 3 (Sprint)** — `end_sprint_X.md` written, architect spot-checked code, tester verified

## Ports

| Port | Service |
|------|---------|
| `3456` | CCM server |
| `5173` | Dashboard dev (Vite) |
| `6006` | Storybook |

## Troubleshooting

**`bun install` fails on lefthook prepare hook**
→ The repo must be a git repo. Run `git init` once and re-install.

**`bun run typecheck` errors on missing path alias**
→ Confirm your IDE picked up `tsconfig.base.json`. Restart TS server.

**Playwright timeouts in CI**
→ Tests spawn `bun run dev`; ensure no port collision on 5173.

**Stale Bun cache after dep update**
→ `rm -rf node_modules packages/*/node_modules bun.lockb && bun install`
