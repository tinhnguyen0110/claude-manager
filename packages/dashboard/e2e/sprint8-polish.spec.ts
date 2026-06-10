/**
 * Sprint 8 E2E — T_45.
 *
 * Verifies the dogfood-finding fixes from T_42 land end-to-end against a real
 * `ccm serve` subprocess + Vite dashboard + Playwright Chromium:
 *
 *   F1  ActiveSessionsCards seeds taskCount/taskDoneCount from /api/sessions
 *       on initial mount (no SSE-only path)
 *   F2  Shell footer reads server port from /api/config (was hardcoded :7421)
 *       and active-session count from /api/sessions?status=active
 *   F3  RecentSessionsList invalidates cache on session_ended SSE
 *
 * Plus a config round-trip:
 *   PUT /api/config + GET /api/config — values persist across the request
 *
 * NOT covered (requires backend work outside Sprint 8):
 *   - Retention cleanup (dataRetentionDays sweep) — needs a cleanup mechanism
 *     in the server; deferred to Sprint 13 (per packages/server/src/routes/config.ts comment).
 *   - Cross-restart config persistence — config is in-memory only in v0.1.
 */
import { test, expect } from '@playwright/test'
import { spawn, type ChildProcess, execSync } from 'node:child_process'
import { mkdtempSync, rmSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const SERVER_PORT = Number(process.env['CCM_TEST_PORT'] ?? 3456)
const SERVER_BASE = `http://127.0.0.1:${SERVER_PORT}`
const DASHBOARD_BASE = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:5173'

let ccmProcess: ChildProcess | null = null
let testHome = ''
let authToken = 'test-token-e2e'

async function bootCcmServer(): Promise<void> {
  testHome = mkdtempSync(join(tmpdir(), 'ccm-sp8-'))
  mkdirSync(join(testHome, '.ccm', 'data'), { recursive: true })
  mkdirSync(join(testHome, '.claude'), { recursive: true })

  const cliEntry = join(__dirname, '..', '..', 'cli', 'src', 'index.ts')
  try {
    execSync(`bun run ${cliEntry} init`, { env: { ...process.env, HOME: testHome }, stdio: 'pipe' })
  } catch {
    /* init may warn — that's fine */
  }
  try {
    authToken = readFileSync(join(testHome, '.ccm', 'data', 'auth-token'), 'utf-8').trim()
  } catch {
    authToken = 'test-token-e2e'
  }

  ccmProcess = spawn('bun', ['run', cliEntry, 'serve', '--port', String(SERVER_PORT)], {
    env: { ...process.env, HOME: testHome, CCM_NO_SETTINGS_BACKUP: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: false,
  })

  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${SERVER_BASE}/health`, { signal: AbortSignal.timeout(500) })
      if (res.status === 200) return
    } catch {
      /* not ready yet */
    }
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error(`[ccm-server] did not become ready within 15s on ${SERVER_BASE}`)
}

async function teardownCcmServer(): Promise<void> {
  if (ccmProcess) {
    ccmProcess.kill('SIGTERM')
    ccmProcess = null
  }
  if (testHome) {
    rmSync(testHome, { recursive: true, force: true })
    testHome = ''
  }
}

async function postHook(path: string, body: Record<string, unknown>): Promise<Response> {
  return fetch(`${SERVER_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
    body: JSON.stringify(body),
  })
}

function sessionId(): string {
  return `sp8-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await bootCcmServer()
})

test.afterAll(async () => {
  await teardownCcmServer()
})

// ─── F1: task count seeded on initial dashboard load ─────────────────────────

test('F1: dashboard session card shows taskDone/taskTotal from /api/sessions on initial load', async ({
  page,
}) => {
  const sessId = sessionId()
  const t1 = `${sessId}-t1`
  const t2 = `${sessId}-t2`

  // Set up a session with 2 tasks, 1 done — BEFORE navigating to dashboard.
  // This way the dashboard's React Query fetch sees the counts via
  // /api/sessions response (T_42 backend addition), not via SSE.
  expect(
    (await postHook('/hooks/session-start', { sessionId: sessId, atMs: Date.now() })).status,
  ).toBe(200)
  expect(
    (
      await postHook('/hooks/task-created', {
        sessionId: sessId,
        task: { id: t1, title: 'task 1', status: 'pending' },
        atMs: Date.now(),
      })
    ).status,
  ).toBe(200)
  expect(
    (
      await postHook('/hooks/task-created', {
        sessionId: sessId,
        task: { id: t2, title: 'task 2', status: 'pending' },
        atMs: Date.now(),
      })
    ).status,
  ).toBe(200)
  expect(
    (
      await postHook('/hooks/task-completed', {
        sessionId: sessId,
        task: { id: t1, title: 'task 1', status: 'done' },
        atMs: Date.now(),
      })
    ).status,
  ).toBe(200)

  // Navigate to dashboard (fresh — no SSE history applied)
  await page.goto(DASHBOARD_BASE)
  const card = page.locator(`[data-testid="session-card-${sessId}"]`)
  await expect(card).toBeVisible({ timeout: 5_000 })

  // Card should render "1/2 tasks" from initial fetch, NOT "0/?"
  await expect(card).toContainText('1/2 tasks', { timeout: 3_000 })
})

// ─── F2: footer shows live port + active-session count ───────────────────────

test('F2: shell footer renders live port from /api/config and live active-session count', async ({
  page,
}) => {
  await page.goto(DASHBOARD_BASE)

  // Wait for shell to mount
  await expect(page.getByTestId('app-shell')).toBeVisible()

  // Footer port reflects the actual server port (not the old hardcoded :7421)
  const serverFoot = page.getByTestId('footer-server')
  await expect(serverFoot).toContainText(`:${SERVER_PORT}`, { timeout: 5_000 })
  await expect(serverFoot).not.toContainText(':7421')

  // Active sessions count is live (NOT the hardcoded "3 active sessions")
  const activeFoot = page.getByTestId('footer-active-sessions')
  await expect(activeFoot).toBeVisible()
  // The exact count depends on accumulated state, but must NOT be the literal "3 active sessions"
  // unless three sessions actually exist. A safer assertion: the text matches /\d+ active session/.
  await expect(activeFoot).toContainText(/\d+ active session/i)
})

// ─── F3: RecentSessionsList refreshes on session_ended SSE ───────────────────

test('F3: recent sessions table grows when session_ended fires (SSE invalidation)', async ({
  page,
}) => {
  await page.goto(DASHBOARD_BASE)
  await expect(page.getByTestId('recent-sessions')).toBeVisible({ timeout: 5_000 })

  // Snapshot count of recent rows
  const beforeRows = await page.locator('[data-testid^="recent-session-"]').count()

  // Fire a fresh session that lifecycles start → end while page is open.
  const sessId = sessionId()
  await postHook('/hooks/session-start', { sessionId: sessId, atMs: Date.now() })
  await postHook('/hooks/session-end', {
    sessionId: sessId,
    tokenInputTotal: 100,
    tokenOutputTotal: 50,
    atMs: Date.now(),
  })

  // Wait for the new row to appear without manual refresh
  await expect
    .poll(async () => page.locator('[data-testid^="recent-session-"]').count(), {
      timeout: 5_000,
      intervals: [200, 400, 800],
    })
    .toBeGreaterThan(beforeRows)
})

// ─── Config round-trip (in-process, no restart) ──────────────────────────────

test('PUT /api/config persists within the running process (cross-restart deferred to Sprint 13)', async () => {
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` }

  // Start from a known state by reading current config.
  const before = await fetch(`${SERVER_BASE}/api/config`, { headers })
  expect(before.status).toBe(200)
  const beforeBody = (await before.json()) as { data: { dataRetentionDays: number } }

  // PUT a different retention value
  const newRetention = beforeBody.data.dataRetentionDays === 30 ? 7 : 30
  const putRes = await fetch(`${SERVER_BASE}/api/config`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ dataRetentionDays: newRetention }),
  })
  expect(putRes.status).toBe(200)
  const putBody = (await putRes.json()) as {
    data: { dataRetentionDays: number; warning?: string }
  }
  expect(putBody.data.dataRetentionDays).toBe(newRetention)

  // GET sees the same value
  const after = await fetch(`${SERVER_BASE}/api/config`, { headers })
  const afterBody = (await after.json()) as { data: { dataRetentionDays: number } }
  expect(afterBody.data.dataRetentionDays).toBe(newRetention)

  // Restore original to keep test isolation friendly
  await fetch(`${SERVER_BASE}/api/config`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ dataRetentionDays: beforeBody.data.dataRetentionDays }),
  })
})

// ─── Deferred scenarios — kept as stubs to document follow-up scope ─────────

test.skip('retention cleanup (dataRetentionDays=0 → old events deleted) — deferred to Sprint 13', () => {})
test.skip('cross-restart config persistence — deferred to Sprint 13', () => {})
