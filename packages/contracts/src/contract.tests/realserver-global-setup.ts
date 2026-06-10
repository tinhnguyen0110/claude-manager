/**
 * Vitest globalSetup — boots the real Hono server for behavior-validation
 * contract tests. Companion to prism-global-setup.ts.
 *
 * ─── TWO-TARGET STRATEGY ─────────────────────────────────────────────────────
 * Keep BOTH configs permanently:
 *
 *   Prism mock  (vitest.contract.config.ts)
 *     → validates SHAPES match OpenAPI spec; runs without a backend (spec-first)
 *
 *   Real server (vitest.realserver.config.ts, this file)
 *     → validates BEHAVIOUR: auth, idempotency, DB persistence, pagination edge cases
 *     → catches handler bugs Prism always masks (Prism returns 200 for valid shapes)
 *
 * Rule of thumb: shape → Prism. Behaviour → real server.
 *
 * ─── IMPLEMENTATION NOTES ────────────────────────────────────────────────────
 * We spawn the server as a CHILD PROCESS (not inline import) because:
 *   - Vitest's globalSetup runs in Vite's module context which cannot resolve
 *     Bun-native built-ins like `bun:sqlite`.
 *   - Running as a subprocess lets Bun handle all native modules natively.
 *   - This mirrors the Prism setup pattern and is equally teardown-safe.
 *
 * The child process writes `READY:<port>\n` to stdout when it's listening;
 * we read that line to know the port and construct REAL_SERVER_URL.
 *
 * ─── STATUS ──────────────────────────────────────────────────────────────────
 * T20 ✅ — /health works; server boots cleanly
 * T21 ✅ — hook receiver routes mounted; hooks.contract.test.ts can activate
 * T22 🔄 — REST routes in progress; sessions/hooks-mgmt tests activate on completion
 * T23 ⏳ — SSE/broadcaster pending; sse.contract.test.ts stays .todo()
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdir, rm } from 'node:fs/promises'

const __dirname = dirname(fileURLToPath(import.meta.url))

// test-server-main.ts lives in packages/server/test/helpers/
const TEST_SERVER_SCRIPT = resolve(__dirname, '../../../server/test/helpers/test-server-main.ts')

// ─── Exported runtime constants ───────────────────────────────────────────────

/** Resolved after setup(). Port is 0 before setup runs. */
export let REAL_SERVER_PORT = 0
export let REAL_SERVER_HOST = '127.0.0.1'
export let REAL_SERVER_URL = ''

/** Isolated tmp directory for settings.json during this test run. */
export let TEST_DATA_DIR = ''

// ─── Module-level handles ─────────────────────────────────────────────────────

let serverProcess: ChildProcess | null = null
let testDataDir = ''
let weStartedServer = false

// ─── Auth helper ──────────────────────────────────────────────────────────────

/**
 * Merge `Authorization: Bearer test-token` into a fetch RequestInit.
 * For /api/* endpoints (hooks/* are public — security: [] in openapi.yaml).
 */
export function withAuth(init: RequestInit = {}): RequestInit {
  const headers = new Headers(init.headers ?? {})
  headers.set('Authorization', 'Bearer test-token')
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  return { ...init, headers }
}

/** Convenience: authenticated GET/POST/etc to the real server. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${REAL_SERVER_URL}${path}`, withAuth(init))
}

/** Convenience: unauthenticated fetch (testing 401 behaviour). */
export async function apiFetchNoAuth(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers ?? {})
  headers.set('Content-Type', 'application/json')
  return fetch(`${REAL_SERVER_URL}${path}`, { ...init, headers })
}

// ─── Readiness check ─────────────────────────────────────────────────────────

async function isServerReady(url: string): Promise<boolean> {
  try {
    const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(500) })
    return res.status === 200
  } catch {
    return false
  }
}

async function waitForServer(url: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await isServerReady(url)) return
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error(`Real server not ready at ${url} after ${timeoutMs}ms`)
}

// ─── Setup / teardown ─────────────────────────────────────────────────────────

export async function setup(): Promise<void> {
  // 1. Isolated data directory
  testDataDir = join(tmpdir(), `ccm-rs-${Date.now()}-${Math.random().toString(36).slice(2)}`)
  await mkdir(join(testDataDir, '.claude'), { recursive: true })
  TEST_DATA_DIR = testDataDir

  // 2. Spawn the real server as a Bun subprocess
  //    - PORT 0 → OS assigns free port; server reports it via stdout
  //    - TEST_DATA_DIR → settings.json isolation
  console.log(`[realserver-setup] Spawning real server from ${TEST_SERVER_SCRIPT} …`)

  serverProcess = spawn('bun', [TEST_SERVER_SCRIPT], {
    env: {
      ...process.env,
      NODE_ENV: 'test',
      TEST_DATA_DIR: testDataDir,
      TEST_SERVER_PORT: '0',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: false,
  })

  serverProcess.on('error', (err) => {
    console.error('[realserver-setup] Failed to spawn server:', err.message)
  })

  serverProcess.stderr?.on('data', (chunk: Buffer) => {
    // Surface server errors in test output
    process.stderr.write(`[test-server] ${chunk}`)
  })

  // 3. Read the port from the first stdout line: "READY:<port>\n"
  let resolvedPort = 0
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for READY signal')), 10_000)
    let buf = ''
    serverProcess!.stdout!.on('data', (chunk: Buffer) => {
      buf += chunk.toString()
      const match = /READY:(\d+)/.exec(buf)
      if (match?.[1]) {
        clearTimeout(timer)
        resolvedPort = Number(match[1])
        resolve()
      }
    })
    serverProcess!.on('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`Server exited with code ${code ?? '?'} before signalling ready`))
    })
  })

  REAL_SERVER_PORT = resolvedPort
  REAL_SERVER_HOST = '127.0.0.1'
  REAL_SERVER_URL = `http://${REAL_SERVER_HOST}:${REAL_SERVER_PORT}`
  weStartedServer = true

  // 4. Secondary health-check (belt-and-suspenders)
  await waitForServer(REAL_SERVER_URL, 5_000)

  // 5. Override env so _helpers.ts (MOCK_BASE_URL / bootMockServer) points to
  //    the real server instead of Prism's port 4010.
  //    globalSetup runs before Vitest forks workers, so workers inherit this env.
  process.env['CCM_MOCK_URL'] = REAL_SERVER_URL

  console.log(`[realserver-setup] Real server ready on ${REAL_SERVER_URL}`)
}

export async function teardown(): Promise<void> {
  if (weStartedServer && serverProcess) {
    console.log('[realserver-setup] Stopping real server …')
    serverProcess.kill('SIGTERM')
    serverProcess = null
    weStartedServer = false
  }

  if (testDataDir) {
    await rm(testDataDir, { recursive: true, force: true }).catch(() => undefined)
    testDataDir = ''
  }

  REAL_SERVER_PORT = 0
  REAL_SERVER_URL = ''
  TEST_DATA_DIR = ''

  console.log('[realserver-setup] Real server stopped')
}
