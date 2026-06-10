# CLI design

The `ccm` CLI is a peer of the dashboard, not a fallback for it. They serve different needs.

## Rule of thumb

| Use case | Surface |
|---|---|
| Destructive lifecycle (install / uninstall / destroy) | **CLI** |
| Quick switches (provider, hook enable/disable) | **CLI** |
| Debugging (server up? hooks installed? settings valid?) | **CLI** (`ccm doctor`) |
| Tail logs while reproducing a bug | **CLI** (`ccm logs`) |
| Headless / CI / scripts (automation, AI agents driving CCM) | **CLI** |
| Complex creation (build a custom hook with bash editor) | **UI** |
| Real-time observability (live tool calls, token counter, plan panel) | **UI** |
| Multi-field configuration with cross-field validation | **UI** |
| Visual diffs (plan v3 ↔ v2, settings.json drift) | **UI** |
| Browse/search across many entities | **UI** |

**Heuristic**: if you can do it in 1–2 commands and the output fits on a terminal screen, it belongs in the CLI. If it requires forms, charts, or coordinated state, it belongs in the UI.

## Surface area (by sprint)

### Sprint 5 — lifecycle + observability
```bash
ccm init                                # setup wizard, install hooks
ccm serve [--daemon]                    # start server
ccm status                              # health snapshot
ccm doctor                              # full self-diagnosis
ccm logs [--tail N] [--error]           # tail server logs
ccm uninstall [--scope ...] [--all-projects]
                                        # remove hooks, keep data
ccm destroy [--yes]                     # remove everything (typed confirm)
```

### Sprint 9 — hook management subcommands
```bash
ccm hooks list [--scope ...]            # table view
ccm hooks remove <id|name>              # delete one
ccm hooks disable <id|name>             # toggle off
ccm hooks enable <id|name>              # toggle on
ccm hooks sync [--direction ...]        # reconcile DB ↔ settings.json
```

### Sprint 13 — provider subcommands
```bash
ccm provider list                       # all profiles + active indicator
ccm provider use <name>                 # one-click activate from terminal
ccm provider add                        # interactive wizard
ccm provider remove <name> [--force]    # delete profile
```

## Safety rules

### Typed-string confirmation (not y/n)

`ccm destroy` and `ccm provider remove --force` (without `--force`) prompt for a typed string, not y/n. Y/n is too easy to fat-finger after a long terminal session.

```
$ ccm destroy
About to delete ~/.ccm/ permanently. This includes:
  - 47 sessions
  - 3 plans
  - 12 settings backups
Type "destroy ccm" to confirm: _
```

Same pattern as `git push --force-with-lease` workflows or `kubectl delete namespace`.

### `--yes` flag for scripted use

Every destructive command accepts `--yes` to skip the prompt. Documented as **dangerous, intended for CI**. If a user types this in an interactive shell, they own the result.

### Unknown-keys preservation (ADR-007)

Every CLI write to settings.json goes through the same unknown-keys-safe writer as the dashboard. CLI never drops user keys.

### `ccm uninstall` default scope

Default = remove from **every scope CCM previously wrote into**, tracked in `~/.ccm/data/install-state.json`. This avoids the "I uninstalled but hooks still fire in another project" support ticket.

Override via `--scope global|project` (limit to one) or `--all-projects` (force scan + clean every project's `.claude/settings.json`).

## Output discipline

- **Structured text** (not JSON) by default — humans first
- **`--json` flag** on every command for machine consumption (CI, agents, scripts)
- **Exit codes**: 0 (success), 1 (warn / partial), 2 (fail) — no overloaded codes
- **Color** auto-detected from TTY; `NO_COLOR=1` env disables; `--no-color` flag overrides

## Headless / agent use

CCM is itself a tool used by Claude Code agents. The CLI is the primary integration point for AI-driven workflows:

```bash
# An agent diagnosing why hooks aren't firing
ccm doctor --json | jq '.checks[] | select(.status == "fail")'

# An agent switching providers mid-session
ccm provider use openrouter

# An agent cleaning up after a test run
ccm hooks remove test-injection-hook
```

All commands must be stable, scriptable, and idempotent.

## Anti-patterns we avoid

- **`ccm gui`** to launch the dashboard — just open the URL. Don't bundle the CLI with browser-launching logic.
- **Interactive prompts on commands intended for scripts** — `ccm hooks remove <id>` with no flags should error if stdin is not a TTY (force `--yes` or piped input).
- **Hidden filesystem state** — every CLI write must be discoverable via `ccm doctor` or by listing `~/.ccm/`.
- **Silent failures** — every error gets a non-zero exit code AND human-readable output AND structured `--json` output.
