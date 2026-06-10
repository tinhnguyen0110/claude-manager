#!/usr/bin/env bash
# scripts/e2e-fixture-smoke.sh — Sprint 70 E2E smoke test
#
# Verifies each Branch A tab by writing via CCM API + asserting filesystem output.
# The live server (127.0.0.1:3456) writes to process.cwd()/.claude/ (ClaudeManager root).
#
# Usage: bash scripts/e2e-fixture-smoke.sh
# Prerequisites: CCM server running on port 3456

set -euo pipefail

SERVER="http://127.0.0.1:3456"
CWD_DOT_CLAUDE="$(pwd)/.claude"
FIXTURE="$(pwd)/test-fixtures/project-scope-test"
PASS=0
FAIL=0
RESULTS=()

# ─── Helpers ──────────────────────────────────────────────────────────────────

pass() {
  PASS=$((PASS + 1))
  RESULTS+=("✅ $1")
  echo "  ✅ $1"
}

fail() {
  FAIL=$((FAIL + 1))
  RESULTS+=("❌ $1: $2")
  echo "  ❌ $1: $2"
}

section() {
  echo ""
  echo "── $1 ──────────────────────────────"
}

cleanup() {
  # Remove test artifacts from .claude/
  rm -f "${CWD_DOT_CLAUDE}/agents/e2e-smoke-agent.md" 2>/dev/null || true
  rm -f "${CWD_DOT_CLAUDE}/skills/e2e-smoke-skill.md" 2>/dev/null || true
}

# ─── Health check ─────────────────────────────────────────────────────────────

section "Server health"
HEALTH=$(curl -sf "${SERVER}/health" 2>/dev/null || echo "FAIL")
if echo "${HEALTH}" | grep -q '"status":"ok"' 2>/dev/null || echo "${HEALTH}" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('data',{}).get('status',''))" 2>/dev/null | grep -q "ok"; then
  pass "Server is running on ${SERVER}"
else
  fail "Server health" "Server not reachable at ${SERVER} — is CCM running?"
  echo ""
  echo "ABORT: Server not running. Start with: bun run --filter @ccm/server dev"
  exit 1
fi

# ─── Tab 1: Agents ────────────────────────────────────────────────────────────

section "Agents tab"
cleanup

# Write agent via API
AGENT_RESP=$(curl -sf -X PUT "${SERVER}/api/agents/files/project/e2e-smoke-agent" \
  -H "Content-Type: application/json" \
  -d '{"name":"e2e-smoke-agent","description":"Sprint 70 E2E test agent","model":"sonnet","memory":"project","color":"#ff0000","body":"# E2E Smoke Agent\nThis is a test."}' 2>/dev/null || echo '{"success":false}')

if echo "${AGENT_RESP}" | python3 -c "import sys,json; d=json.load(sys.stdin); exit(0 if d.get('success') else 1)" 2>/dev/null; then
  # Verify file on disk
  AGENT_FILE="${CWD_DOT_CLAUDE}/agents/e2e-smoke-agent.md"
  if [ -f "${AGENT_FILE}" ]; then
    if grep -q "name: " "${AGENT_FILE}" && grep -q "description: " "${AGENT_FILE}"; then
      pass "Agents: PUT /api/agents/files/project/e2e-smoke-agent → file exists with frontmatter"
    else
      fail "Agents" "File exists but missing frontmatter: $(head -5 ${AGENT_FILE})"
    fi
    # Verify YAML structure
    if grep -q "model: sonnet" "${AGENT_FILE}"; then
      pass "Agents: model field in frontmatter"
    else
      fail "Agents model field" "Expected 'model: sonnet' in frontmatter"
    fi
  else
    fail "Agents" "File not written at ${AGENT_FILE}"
  fi
else
  fail "Agents" "API returned failure: ${AGENT_RESP}"
fi

# ─── Tab 2: Skills ────────────────────────────────────────────────────────────

section "Skills tab"

SKILL_RESP=$(curl -sf -X PUT "${SERVER}/api/skills/files/project/e2e-smoke-skill" \
  -H "Content-Type: application/json" \
  -d '{"name":"e2e-smoke-skill","description":"Sprint 70 E2E test skill","body":"# E2E Smoke Skill\nThis is a test skill."}' 2>/dev/null || echo '{"success":false}')

if echo "${SKILL_RESP}" | python3 -c "import sys,json; d=json.load(sys.stdin); exit(0 if d.get('success') else 1)" 2>/dev/null; then
  SKILL_FILE="${CWD_DOT_CLAUDE}/skills/e2e-smoke-skill.md"
  if [ -f "${SKILL_FILE}" ]; then
    if grep -q "name: " "${SKILL_FILE}" && grep -q "description: " "${SKILL_FILE}"; then
      pass "Skills: PUT /api/skills/files/project/e2e-smoke-skill → file exists with frontmatter"
    else
      fail "Skills" "File exists but missing frontmatter"
    fi
  else
    fail "Skills" "File not written at ${SKILL_FILE}"
  fi
else
  SKILL_ERR=$(echo "${SKILL_RESP}" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('error',{}).get('message','unknown')[:80])" 2>/dev/null || echo "parse error")
  fail "Skills" "API failure: ${SKILL_ERR}"
fi

# ─── Tab 3: Hooks ─────────────────────────────────────────────────────────────

section "Hooks tab"

# Create hook definition + instance
HOOK_DEF_RESP=$(curl -sf -X POST "${SERVER}/api/hooks/definitions" \
  -H "Content-Type: application/json" \
  -d '{"name":"e2e-smoke-hook","triggerEvent":"PreToolUse","executionType":"script","actionType":"observe","triggerMatcher":"Bash"}' 2>/dev/null || echo '{"success":false}')

if echo "${HOOK_DEF_RESP}" | python3 -c "import sys,json; d=json.load(sys.stdin); exit(0 if d.get('success') else 1)" 2>/dev/null; then
  HOOK_DEF_ID=$(echo "${HOOK_DEF_RESP}" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('data',{}).get('id',''))" 2>/dev/null || echo "")
  if [ -n "${HOOK_DEF_ID}" ]; then
    pass "Hooks: POST /api/hooks/definitions → definition created (id=${HOOK_DEF_ID:0:8}...)"
    # Install instance in user scope
    HOOK_INST_RESP=$(curl -sf -X POST "${SERVER}/api/hooks/instances" \
      -H "Content-Type: application/json" \
      -d "{\"definitionId\":\"${HOOK_DEF_ID}\",\"scope\":\"user\",\"enabled\":true}" 2>/dev/null || echo '{"success":false}')
    if echo "${HOOK_INST_RESP}" | python3 -c "import sys,json; d=json.load(sys.stdin); exit(0 if d.get('success') else 1)" 2>/dev/null; then
      pass "Hooks: POST /api/hooks/instances → instance installed"
    else
      fail "Hooks instance" "Instance install failed"
    fi
    # Clean up: delete the definition
    curl -sf -X DELETE "${SERVER}/api/hooks/definitions/${HOOK_DEF_ID}" >/dev/null 2>&1 || true
  else
    fail "Hooks" "Definition created but no id returned"
  fi
else
  HOOK_ERR=$(echo "${HOOK_DEF_RESP}" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('error',{}).get('message','unknown')[:80])" 2>/dev/null || echo "parse error")
  fail "Hooks" "API failure: ${HOOK_ERR}"
fi

# ─── Tab 4: MCP Servers ───────────────────────────────────────────────────────

section "MCP Servers tab"

MCP_RESP=$(curl -sf -X POST "${SERVER}/api/mcp/servers" \
  -H "Content-Type: application/json" \
  -d '{"scope":"user","name":"e2e-smoke-mcp","type":"stdio","command":"npx","args":["-y","test-mcp-server"]}' 2>/dev/null || echo '{"success":false}')

if echo "${MCP_RESP}" | python3 -c "import sys,json; d=json.load(sys.stdin); exit(0 if d.get('success') else 1)" 2>/dev/null; then
  pass "MCP: POST /api/mcp/servers → server created"
  # Verify via GET
  MCP_GET=$(curl -sf "${SERVER}/api/mcp/servers/user/e2e-smoke-mcp" 2>/dev/null || echo '{"success":false}')
  if echo "${MCP_GET}" | python3 -c "import sys,json; d=json.load(sys.stdin); exit(0 if d.get('success') else 1)" 2>/dev/null; then
    pass "MCP: GET /api/mcp/servers/user/e2e-smoke-mcp → server readable"
  else
    fail "MCP GET" "Server not readable after creation"
  fi
  # Clean up
  curl -sf -X DELETE "${SERVER}/api/mcp/servers/user/e2e-smoke-mcp" >/dev/null 2>&1 || true
else
  MCP_ERR=$(echo "${MCP_RESP}" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('error',{}).get('message','unknown')[:80])" 2>/dev/null || echo "parse error")
  fail "MCP" "API failure: ${MCP_ERR}"
fi

# ─── Tab 5: Settings (CCM Config) ─────────────────────────────────────────────

section "CCM Settings tab"

# Read current settings, then write logLevel
SETTINGS_GET=$(curl -sf "${SERVER}/api/settings?scope=user" 2>/dev/null || echo '{"success":false}')
if echo "${SETTINGS_GET}" | python3 -c "import sys,json; d=json.load(sys.stdin); exit(0 if d.get('success') else 1)" 2>/dev/null; then
  pass "Settings: GET /api/settings?scope=user → readable"
else
  fail "Settings GET" "Settings not readable"
fi

# Write logLevel
SETTINGS_PUT=$(curl -sf -X PUT "${SERVER}/api/settings?scope=user" \
  -H "Content-Type: application/json" \
  -d '{"logLevel":"standard"}' 2>/dev/null || echo '{"success":false}')
if echo "${SETTINGS_PUT}" | python3 -c "import sys,json; d=json.load(sys.stdin); exit(0 if d.get('success') else 1)" 2>/dev/null; then
  pass "Settings: PUT /api/settings → logLevel written"
else
  fail "Settings PUT" "Write failed"
fi

# ─── Tab 6: Model Config ──────────────────────────────────────────────────────

section "Model Config tab"

MODEL_RESP=$(curl -sf -X PUT "${SERVER}/api/settings?scope=user" \
  -H "Content-Type: application/json" \
  -d '{"model":"claude-sonnet-4-6"}' 2>/dev/null || echo '{"success":false}')
if echo "${MODEL_RESP}" | python3 -c "import sys,json; d=json.load(sys.stdin); exit(0 if d.get('success') else 1)" 2>/dev/null; then
  pass "Model: PUT /api/settings model=claude-sonnet-4-6 → written"
else
  fail "Model" "Write failed"
fi

# ─── Tab 7: Feature Flags ─────────────────────────────────────────────────────

section "Feature Flags tab"

FLAGS_RESP=$(curl -sf -X PUT "${SERVER}/api/settings?scope=user" \
  -H "Content-Type: application/json" \
  -d '{"env":{"CLAUDE_CODE_ENABLE_TELEMETRY":"1"}}' 2>/dev/null || echo '{"success":false}')
if echo "${FLAGS_RESP}" | python3 -c "import sys,json; d=json.load(sys.stdin); exit(0 if d.get('success') else 1)" 2>/dev/null; then
  pass "Feature Flags: PUT env.CLAUDE_CODE_ENABLE_TELEMETRY=1 → written"
else
  fail "Feature Flags" "Write failed"
fi

# ─── Tab 8: Status Line ───────────────────────────────────────────────────────

section "Status Line tab"

STATUS_RESP=$(curl -sf -X PUT "${SERVER}/api/settings?scope=user" \
  -H "Content-Type: application/json" \
  -d '{"statusLine":{"type":"command","command":"npx -y ccstatusline@latest"}}' 2>/dev/null || echo '{"success":false}')
if echo "${STATUS_RESP}" | python3 -c "import sys,json; d=json.load(sys.stdin); exit(0 if d.get('success') else 1)" 2>/dev/null; then
  pass "Status Line: PUT statusLine.command → written"
else
  fail "Status Line" "Write failed"
fi

# ─── Tab 9: Providers ─────────────────────────────────────────────────────────

section "Providers tab"

# List providers to find one to activate
PROVIDERS=$(curl -sf "${SERVER}/api/providers" 2>/dev/null || echo '[]')
PROVIDER_COUNT=$(echo "${PROVIDERS}" | python3 -c "import sys,json; d=json.load(sys.stdin); print(len(d) if isinstance(d,list) else len(d.get('data',{}).get('items',[])))" 2>/dev/null || echo "0")
if [ "${PROVIDER_COUNT}" -gt 0 ]; then
  pass "Providers: GET /api/providers → ${PROVIDER_COUNT} profiles readable"
else
  fail "Providers" "No profiles returned or API error"
fi

# ─── Summary ──────────────────────────────────────────────────────────────────

cleanup

echo ""
echo "════════════════════════════════════════"
echo "Sprint 70 E2E Smoke Test Results"
echo "════════════════════════════════════════"
echo "PASS: ${PASS} | FAIL: ${FAIL}"
echo ""
for r in "${RESULTS[@]}"; do
  echo "  ${r}"
done
echo ""
if [ "${FAIL}" -gt 0 ]; then
  echo "❌ ${FAIL} test(s) failed — see above for details"
  exit 1
else
  echo "✅ All ${PASS} tests passed"
  exit 0
fi
