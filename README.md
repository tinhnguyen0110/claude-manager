# CCM — Claude Code Manager

> A control plane for the Claude Code CLI. Server, hooks, and dashboard that give you **observability and configuration management** on top of your Claude Code sessions.

> *See what Claude is doing. Control how it behaves. Learn from every session.*

🔗 **Live demo:** [demo.tinhdev.com/claude-manager](https://demo.tinhdev.com/claude-manager/)

![CCM — Dashboard](docs/dashboard.png)

*The Dashboard: live sessions streaming over SSE, tokens-today & estimated cost, task completion, and today's activity — observability across every Claude Code session.*

---

## Features

- **🔭 Live observability** — every Claude Code session streams into CCM via a JSONL tracer. The dashboard surfaces sessions, tasks, plans, tool calls, and a timeline.
- **⚙️ Configuration management** — 6 manager screens (Agents, Skills, MCP servers, Plugins, Status line, Hooks). `settings.json` round-trips safely, preserving unknown keys.
- **💬 Conversation history** — browse past Claude Code sessions stored in `~/.claude/projects/`, with two-layer path-traversal hardening.
- **🕸️ Reference graph** — tracks dependencies between agents, skills, MCP servers, and plugins for "what uses X" queries.
- **💰 Cost tracking** — per-session cost via Anthropic public pricing (Opus / Sonnet / Haiku).
- **📊 Analytics** — token trend, agent usage, tool distribution, and cost breakdown over a date range.

## Quick start

CCM is a single-user dev tool that runs on `127.0.0.1:3456` (loopback only).

```bash
docker compose up -d        # dashboard: http://localhost:3456
```

Or with Bun directly:

```bash
bun install
bun run dev                 # server :3456 + dashboard :5173
```

## Architecture

| Package | Purpose |
|---|---|
| `packages/cli/` | `ccm` CLI — `init`, `serve`, `status`, `doctor`, `hooks`, `providers` |
| `packages/server/` | Bun + Hono server, JSONL tracer, REST API, SSE, hooks, conversations |
| `packages/contracts/` | OpenAPI 3.1 spec + Zod validators (single source of truth) |
| `packages/shared/` | Cross-package types and utilities |
| `packages/dashboard/` | React + Vite + Tailwind — Dashboard, Sessions, Plans, Analytics |

**Stack:** Bun · Hono · Drizzle ORM · bun:sqlite · TypeScript (strict) · Vite · React 18 · Tailwind · TanStack Query · Recharts · Vitest · Playwright · OpenAPI 3.1 · Zod · Docker.

## Security posture

Single-user dev tool on loopback. Defaults: no auth (`CCM_AUTH=required` opts in), loopback-only bind, AES-256-GCM encryption for any persisted credential, path-traversal hardening on conversation endpoints, container runs non-root. To expose beyond loopback, set `CCM_AUTH=required` + `CCM_HOST=0.0.0.0` and audit first.

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=tinhnguyen0110/claude-manager&type=Date)](https://star-history.com/#tinhnguyen0110/claude-manager&Date)

## License

MIT
