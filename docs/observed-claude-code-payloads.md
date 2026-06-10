# Observed Claude Code Hook Payloads

**Author:** tester-sonnet (independent verification)  
**Date:** 2026-05-02  
**Data source:** `/home/watercry/.intent-mirror/log.txt` — 88,718 rows / 201 MB (intent-mirror captures every hook event Claude Code dispatches in this environment)  
**Secondary source:** `~/.ccm/data/logs/hook-payloads.jsonl` — 98 rows of real ccm Zod validation failures from today's session  
**Method:** streaming `jq` — log never slurped whole

---

## 1. Event Distribution

```
hook_event_name   count
PreToolUse        22,425
PostToolUse       21,934
(other events)     ~44,359 total — only PreToolUse + PostToolUse observed in log
```

No `SessionStart`, `SessionEnd`, `Stop`, `TaskCreated`, `TaskCompleted`, `UserPromptSubmit`, `PostCompact`, or `PermissionRequest` rows appear in the intent-mirror log. Those 8 events have **NO empirical data** — see §5.

---

## 2. Real PostToolUse Payload Shapes Per Tool

Top-level fields are **identical** across all tool names. Only `tool_response` varies per tool.

### 2a. Common top-level envelope (all PostToolUse)

```json
{
  "session_id":       "522afc4e-...",       // UUID string
  "transcript_path":  "/home/.../<session>.jsonl",
  "cwd":              "/home/watercry/.../ClaudeManager",
  "permission_mode":  "bypassPermissions",  // see §4
  "hook_event_name":  "PostToolUse",
  "tool_name":        "Read",
  "tool_input":       { ... },              // tool-specific object
  "tool_response":    { ... },              // see per-tool shapes below
  "tool_use_id":      "toolu_01...",
  "duration_ms":      9,                   // top-level int, absent in ~17% of events
  "agent_type":       "general-purpose"    // present in 73% of events
  // "agent_id":      "af9bd62a..."        // only in sub-agent sessions (~19%)
}
```

Sample filter: `jq 'select(.hook_event_name == "PostToolUse" and .tool_name == "Read")' log.txt | head -1`

### 2b. Bash

```json
"tool_response": {
  "stdout":           "Installed ...\n",
  "stderr":           "",
  "interrupted":      false,
  "isImage":          false,
  "noOutputExpected": false
}
```
Source: first row of log.txt (`toolu_01QgJT8dvQQeZes1M98uVoDx`)

### 2c. Read

```json
"tool_response": {
  "type": "text",
  "file": {
    "filePath":   "/home/watercry/.../sse.ts",
    "content":    "import { refreshToken, ... }",
    "numLines":   207,
    "startLine":  1,
    "totalLines": 207
  }
}
```
Source: `jq 'select(.tool_name == "Read") | .tool_response' log.txt | head -20`

### 2d. Edit

```json
"tool_response": {
  "filePath":       "/home/.../sse.ts",
  "oldString":      "...",
  "newString":      "...",
  "originalFile":   "... full original ...",
  "structuredPatch": [
    { "oldStart": 159, "oldLines": 19, "newStart": 159, "newLines": 25, "lines": [...] }
  ],
  "replaceAll":     false,
  "userModified":   false
}
```
Source: `jq 'select(.tool_name == "Edit") | .tool_response' log.txt | head -30`

### 2e. Write

```json
"tool_response": {
  "type":           "update",          // or "create" for new files
  "filePath":       "/home/.../index.html",
  "content":        "... full new content ...",
  "originalFile":   "... or empty string for new ...",
  "structuredPatch": [...]
}
```
Source: `jq 'select(.tool_name == "Write") | .tool_response' log.txt | head -10`

### 2f. Grep

```json
"tool_response": {
  "mode":      "content",
  "numFiles":  0,
  "filenames": [],
  "content":   "31:    for table in...",
  "numLines":  9
}
```
Source: `jq 'select(.tool_name == "Grep") | .tool_response' log.txt | head -15`

### 2g. Agent

```json
"tool_response": {
  "status":           "completed",
  "prompt":           "Check https://...",
  "agentId":          "af9bd62a19c6827ed",
  "agentType":        "claude-code-guide",
  "content":          [{ "type": "text", "text": "Based on the official..." }],
  "totalDurationMs":  22454,
  "totalTokens":      12339,
  "totalToolUseCount": 1,
  "usage": {
    "input_tokens": 5,
    "cache_creation_input_tokens": 2091,
    "cache_read_input_tokens": 9777,
    "output_tokens": 466,
    "service_tier": "standard"
  }
}
```
Source: `jq 'select(.tool_name == "Agent") | .tool_response' log.txt | head -1`

### 2h. mcp__claude-in-chrome__computer

```json
"tool_response": [
  { "type": "text", "text": "Successfully captured screenshot (1568x714, jpeg) - ID: ss_33800blc7" }
]
```
Array of content items, not an object. Source: `jq 'select(.tool_name == "mcp__claude-in-chrome__computer") | .tool_response[0]' log.txt`

### 2i. mcp__plugin_figma_figma__get_design_context

```json
"tool_response": [
  { "type": "text", "text": "const imgPhatLiXiPhongKara2 = ..." }
]
```
Usually an array. One error case observed where it's a raw JSON string:  
`"tool_response": "Error: res..."` — see §4 for type-variance edge case.  
Source: `jq 'select(.tool_name == "mcp__plugin_figma_figma__get_design_context") | .tool_response | type' log.txt`

### 2j. SendMessage (ccm internal MCP tool)

```json
"tool_response": {
  "success": true,
  "message": "Message sent to demo-teammate's inbox",
  "routing": {
    "sender":  "team-lead",
    "target":  "@demo-teammate",
    "summary": "ask what year it is",
    "content": "What year is it today?"
  }
}
```
Source: `jq 'select(.tool_name == "SendMessage") | .tool_response' log.txt | head -10`

---

## 3. Field-by-Field Gap Analysis

### 3a. Base payload fields

| Real field (Claude Code) | ccm Zod field | Status | Notes |
|---|---|---|---|
| `session_id` | `sessionId` | ❌ MISMATCH | snake_case vs camelCase — breaks ALL events |
| `transcript_path` | *(absent)* | ⚠️ NEW | Always present — path to session transcript JSONL |
| `cwd` | `cwd` | ✅ match | Present in `HookPayloadBase` |
| `permission_mode` | *(absent)* | ⚠️ NEW | `"bypassPermissions"` / `"plan"` / `"acceptEdits"` / `"default"` / `"auto"` |
| `hook_event_name` | *(absent)* | ⚠️ NEW | `"PreToolUse"` / `"PostToolUse"` / `"SessionStart"` etc. |
| `agent_type` | *(absent)* | ⚠️ NEW | Present in 73% of events (`"general-purpose"`, `"backend"`, etc.) |
| `agent_id` | *(absent)* | ⚠️ NEW | Present ~19% — only when Claude is running as a sub-agent |
| `atMs` | `atMs` | 🔍 ABSENT | ccm has it optional; Claude Code never sends it |
| `projectPath` | `projectPath` | 🔍 ABSENT | ccm has it optional; never sent |

### 3b. PreToolUse fields

| Real field | ccm Zod field | Status | Notes |
|---|---|---|---|
| `tool_name` | `toolName` | ❌ MISMATCH | Required field — breaks validation |
| `tool_input` | `toolInput` | ❌ MISMATCH | Object (tool-specific schema) |
| `tool_use_id` | `tool_use_id` | ✅ match | Already snake_case in schema |

### 3c. PostToolUse fields

| Real field | ccm Zod field | Status | Notes |
|---|---|---|---|
| `tool_name` | `toolName` | ❌ MISMATCH | Required field |
| `tool_input` | `toolInput` | ❌ MISMATCH | Object (tool-specific schema) |
| `tool_response` | `toolOutput` | ❌ MISMATCH | Wrong name AND wrong type (`unknown` vs structured object/array/string) |
| `duration_ms` | `durationMs` | ❌ MISMATCH | snake_case vs camelCase; top-level field absent in ~17% of events |
| `tool_use_id` | `tool_use_id` | ✅ match | Correct |
| *(absent)* | `status` | ❌ PHANTOM | Claude Code never sends `status` — ccm marks it **required** → every PostToolUse fails on this field |

**Confirmed by hook-payloads.jsonl:** PreToolUse fails on `[sessionId, toolName]`; PostToolUse fails on `[sessionId, toolName, status]` — exactly 3 required fields that Claude Code either renames or never sends.

### 3d. SessionStart (1 sample in hook-payloads.jsonl)

```json
{
  "session_id": "522afc4e-...",
  "transcript_path": "...",
  "cwd": "...",
  "agent_type": "general-purpose",
  "hook_event_name": "SessionStart",
  "source": "startup",
  "model": "claude-sonnet-4-6"
}
```

| Real field | ccm Zod field | Status |
|---|---|---|
| `session_id` | `sessionId` | ❌ MISMATCH |
| `source` | *(absent)* | ⚠️ NEW — `"startup"` value seen |
| `model` | *(absent)* | ⚠️ NEW — `"claude-sonnet-4-6"` value seen |
| `logLevel` | `logLevel` | 🔍 ABSENT — not present in observed sample |
| `modelProvider` | `modelProvider` | 🔍 ABSENT — `model` (new field) sent instead |

---

## 4. Tool Name Length Distribution

```
Max observed:  44 chars  (mcp__claude-in-chrome__read_network_requests)
Runner-up:     44 chars  (mcp__claude-in-chrome__read_console_messages)
ccm constraint: max(128)

All 32 distinct tool names seen are well under 128 chars. ✅
```

Longest names in dataset:
```
44  mcp__claude-in-chrome__read_network_requests
44  mcp__claude-in-chrome__read_console_messages
43  mcp__plugin_figma_figma__get_design_context
39  mcp__plugin_figma_figma__get_screenshot
39  mcp__pencil__find_empty_space_on_canvas
39  mcp__claude-in-chrome__tabs_context_mcp
```

Current `max(128)` constraint is **safe** for all observed tool names. Even with custom MCP servers, names follow `mcp__<server>__<function>` pattern which caps practical length below 100.

---

## 5. Edge Cases and Surprises

### 5a. `status` field is phantom-required in ccm PostToolUsePayload

`PostToolUsePayload.status: ToolCallStatus` is **required** (no `.optional()`) in the ccm schema, but Claude Code **never sends it**. This causes every single PostToolUse event to fail validation with error `[["status"]]` in addition to the camelCase mismatches. Fix: remove `status` from the schema, OR make it optional and derive it from `tool_response` shape in the handler.

### 5b. `tool_response` is NOT `unknown` — it's strongly typed per tool

The current schema marks `toolOutput: z.unknown().optional()`. Reality:
- **Bash**: `{stdout, stderr, interrupted, isImage, noOutputExpected}` — always an object
- **Read**: `{type: "text", file: {filePath, content, numLines, startLine, totalLines}}`
- **Edit/Write**: `{filePath, structuredPatch, originalFile, ...}` — includes full file content
- **MCP tools**: **array** of content items `[{type, text}]`, NOT an object
- **Some MCP errors**: raw JSON **string** (e.g. `"Error: res..."`) — type varies

Implication: if ccm ever tries to read typed fields from `toolOutput`, it will fail silently (field will be undefined). For the current Sprint 8C/8D scope, `z.unknown()` is workable, but the field name `toolOutput` must become `tool_response`.

### 5c. `duration_ms` is top-level, not inside tool_response, and intermittently absent

Present in 18,205 / 21,934 PostToolUse events (83%). Absent on fast operations (2ms Read). This is already optional in ccm schema (`durationMs: z.number().int().nonnegative().optional()`) — just needs the name fix.

### 5d. `agent_type` is present in 73% of all events but undocumented in any ccm schema

Present in 32,510 / 44,359 tool-use events. Values: `general-purpose`, `backend`, `frontend`, `tester`, `architect`, `Explore`, etc. Absent when Claude runs outside a team context. Currently not in ccm schema at all — unknown whether ccm should store/surface it.

### 5e. `agent_id` only appears for sub-agent sessions

Present in 8,654 events. Only fires when Claude is running as a sub-agent (spawned by another Claude session). Value is an opaque 17-char hex string (not a UUID). Not in ccm schema.

### 5f. Large payloads (up to ~680 KB per event)

Read and Write `tool_response` include **full file content** inline. Largest observed PostToolUse payload: 680 KB (a Read of a 400-line file). If ccm ever stores `tool_response` to the DB, this will balloon the `events` table quickly. Current schema stores `output: b.toolOutput` — once renamed to `tool_response`, the size risk applies.

### 5g. `permission_mode` is new and not in any ccm payload schema

Observed values: `bypassPermissions` (42,994), `plan` (606), `acceptEdits` (504), `default` (250), `auto` (5). Carries security context — could be useful for decision-returning hooks (pre-tool-use, permission). Not currently in ccm schema.

### 5h. SessionStart sends `model` not `modelProvider`

ccm `SessionStartPayload` has `modelProvider: z.string().max(256).optional()`. Real payload sends `model: "claude-sonnet-4-6"` — a different field name carrying a more specific value. If ccm wants to record the model, it needs to read `model` not `modelProvider`.

### 5i. `source: "startup"` in SessionStart — new field

Observed once. Likely indicates the trigger source for the session. Not in ccm schema.

---

## 6. Confidence Assessment Per Hook Event

| Hook Event | Data in log | Confidence | Notes |
|---|---|---|---|
| **PreToolUse** | 22,425 samples | **HIGH** | Field list confirmed; also confirmed by hook-payloads.jsonl failures |
| **PostToolUse** | 21,934 samples | **HIGH** | Full shape documented; `status` phantom field confirmed; `tool_response` type variance documented |
| **SessionStart** | 1 sample (hook-payloads.jsonl) | **MEDIUM-LOW** | One real sample captured; `source`, `model` fields seen; `logLevel`/`modelProvider` absent in this sample |
| **SessionEnd** | 0 samples | **NONE** | Must be discovered empirically; ccm schema is assumption-based |
| **Stop** | 0 samples | **NONE** | Sprint 8B added this event; shape unverified |
| **TaskCreated** | 0 samples | **NONE** | No empirical data |
| **TaskCompleted** | 0 samples | **NONE** | No empirical data |
| **UserPromptSubmit** | 0 samples | **NONE** | No empirical data |
| **PostCompact** | 0 samples | **NONE** | No empirical data |
| **PermissionRequest** | 0 samples | **NONE** | No empirical data |

---

## 7. Summary of Required Schema Changes

Minimum changes to pass real Claude Code payloads (PreToolUse + PostToolUse + SessionStart):

1. **Rename `sessionId` → `session_id`** in `HookPayloadBase` — fixes all 10 events
2. **Rename `toolName` → `tool_name`** in `PreToolUsePayload` + `PostToolUsePayload`
3. **Rename `toolInput` → `tool_input`** in both
4. **Rename `toolOutput` → `tool_response`** in `PostToolUsePayload`
5. **Rename `durationMs` → `duration_ms`** in `PostToolUsePayload`
6. **Remove or make optional `status: ToolCallStatus`** from `PostToolUsePayload` — Claude Code never sends it
7. **Add `transcript_path?: z.string()`** to `HookPayloadBase` (new required field)
8. **Add `hook_event_name?: z.string()`** to `HookPayloadBase`
9. **Add `permission_mode?: z.string()`** to tool-use payloads (or base)
10. **Add `agent_type?: z.string()`** to base
11. **SessionStart**: add `model?: z.string()`, `source?: z.string()` — observed replacing `modelProvider`

All route handlers that read `b.sessionId`, `b.toolName`, etc. must be updated to match.
