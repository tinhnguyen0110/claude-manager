# Project-scope test fixture

This folder simulates a single user project. CCM Branch A (Config) tabs E2E-test against this folder by writing project-scope settings/agents/skills/hooks here, then optionally launching real Claude Code in a tmux session inside this folder.

## Why

CCM Branch A tabs (Hooks, Agents, Skills, MCP, etc.) write to `.claude/settings.json` for project scope. Without a real fixture folder, tests would either:

- Mock everything (catches no path bugs)
- Pollute developer's actual `~/.claude/` (dirty state)

This fixture is isolated, committed (template only), and reset between runs.

## Structure

```
project-scope-test/
├── .claude/
│   ├── settings.json.template   ← committed baseline
│   ├── settings.json            ← runtime, gitignored (created by reset)
│   ├── agents/                  ← runtime, gitignored
│   ├── skills/                  ← runtime, gitignored
│   ├── hooks/                   ← runtime, gitignored
│   └── mcp.json                 ← runtime, gitignored
├── .gitignore                   ← ignores runtime files
├── README.md                    ← this file
└── src/
    └── dummy.ts                 ← so Claude Code has something to read
```

## Usage

### Reset to baseline before test

```bash
./scripts/fixture-reset.sh
```

### Run CCM API write to project scope

```bash
# Tell CCM to use this fixture as project scope
curl http://127.0.0.1:3456/api/providers/<id>/activate?scope=project \
  -d '{"projectPath": "/abs/path/to/test-fixtures/project-scope-test"}'

# Verify file was written
cat test-fixtures/project-scope-test/.claude/settings.json
```

### E2E with real Claude Code (Sprint 56B+ when needed)

```bash
# Start Claude Code inside the fixture (requires global auth already set up)
tmux new-session -d -s ccm-e2e \
  'cd test-fixtures/project-scope-test && claude --dangerously-skip-permissions'

# Capture output after some action
tmux capture-pane -t ccm-e2e -p > /tmp/ccm-e2e-output.txt

# Cleanup
tmux kill-session -t ccm-e2e
```

## What NOT to do

- ❌ Don't commit runtime files (settings.json with credentials, etc.)
- ❌ Don't run tests against `~/.claude/` directly — use this fixture
- ❌ Don't add real API keys to `.template` files (template is for structure, not secrets)

## Reset semantics

`scripts/fixture-reset.sh`:

1. Copies `.claude/settings.json.template` → `.claude/settings.json`
2. Removes `.claude/agents/*`, `.claude/skills/*`, `.claude/hooks/*`, `.claude/mcp.json`
3. Recreates empty agents/skills/hooks dirs (so CCM can write to them)

Idempotent — safe to run before every test.
