/**
 * Contract tests — Server-Sent Events (SSE) endpoint
 *
 * Covers:
 *   GET /events   — SSE stream for live dashboard updates
 *
 * SSE tests are structurally different from REST tests:
 * - Connection must stay open
 * - Events arrive as `data: {...}\n\n` text frames
 * - Each frame must conform to the envelope shape
 * - No mock server needed for frame-shape tests (can use EventSource against
 *   real server in integration), but Prism can validate the endpoint exists
 *   and returns correct Content-Type.
 *
 * All tests are .todo() until T-S2.1 + T-S2.4 land.
 *
 * Gate 1 status codes: 200, 401.
 * Auth: required.
 * Content-Type: text/event-stream (NOT application/json).
 */

import { describe, it, beforeAll, afterAll } from 'vitest'
import { bootMockServer, teardownMockServer, mockFetch, expectStatusCodes } from './_helpers.js'

void bootMockServer
void teardownMockServer
void mockFetch
void expectStatusCodes
void beforeAll
void afterAll

// ─── GET /events ─────────────────────────────────────────────────────────────

describe('GET /events (SSE stream)', () => {
  it.todo('returns 200 with Content-Type: text/event-stream')
  it.todo('requires auth — unauthenticated returns 401 error envelope (JSON)')
  it.todo('stream sends a "connected" event immediately on open')
  it.todo('each event frame is valid JSON parseable to {type, data, timestamp}')
  it.todo('stream sends a heartbeat/ping event at least every 30s')
  it.todo('closing the connection does not cause a server error (graceful cleanup)')
})

// ─── Event payload shapes ─────────────────────────────────────────────────────

describe('SSE event payload shapes', () => {
  it.todo('"session:start" event payload matches {session_id, created_at}')
  it.todo('"session:end" event payload matches {session_id, ended_at, duration_ms}')
  it.todo('"task:update" event payload matches {task_id, session_id, status}')
  it.todo('"tool:call" event payload matches {tool_name, session_id, exit_code}')
  it.todo('"notification" event payload matches {level, message, session_id?}')
  it.todo('unknown event types include raw payload without server crash')
})
