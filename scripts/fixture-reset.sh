#!/usr/bin/env bash
# Reset project-scope test fixture to baseline. Idempotent — safe to run before every test.
#
# Usage: ./scripts/fixture-reset.sh
#
# Sprint 56A — created when first Branch A (Config) tab work needed E2E.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FIXTURE_DIR="$REPO_ROOT/test-fixtures/project-scope-test"
CLAUDE_DIR="$FIXTURE_DIR/.claude"
TEMPLATE="$CLAUDE_DIR/settings.json.template"

if [ ! -f "$TEMPLATE" ]; then
  echo "ERROR: template missing: $TEMPLATE" >&2
  exit 1
fi

# 1. Copy template → runtime settings.json
cp "$TEMPLATE" "$CLAUDE_DIR/settings.json"

# 2. Remove dynamic dirs (agents/skills/hooks) and recreate empty
for sub in agents skills hooks; do
  rm -rf "$CLAUDE_DIR/$sub"
  mkdir -p "$CLAUDE_DIR/$sub"
done

# 3. Remove other runtime files
rm -f "$CLAUDE_DIR/settings.local.json"
rm -f "$CLAUDE_DIR/mcp.json"
rm -rf "$CLAUDE_DIR/plugins"

echo "Fixture reset OK: $FIXTURE_DIR"
