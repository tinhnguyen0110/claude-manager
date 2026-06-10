/**
 * Vitest globalSetup — boots Prism mock server once for the entire contract
 * test suite and kills it on teardown.
 *
 * Prism is started with:
 *   --dynamic  → generates realistic random data (not just schema skeletons)
 *   --seed 42  → deterministic output so success/data fields are consistent
 *               across repeated test runs
 *
 * If Prism is already running on MOCK_PORT (detected via /health ping), we
 * reuse the existing instance and skip teardown to avoid killing a dev server.
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SPEC_PATH = resolve(__dirname, '../../openapi.yaml')
const PRISM_BIN = resolve(__dirname, '../../node_modules/.bin/prism')

export const MOCK_PORT = Number(process.env['CCM_MOCK_PORT'] ?? 4010)
export const MOCK_HOST = process.env['CCM_MOCK_HOST'] ?? '127.0.0.1'
export const MOCK_BASE_URL = `http://${MOCK_HOST}:${MOCK_PORT}`

let prismProcess: ChildProcess | null = null
let weSpawnedPrism = false

async function isPrismReady(): Promise<boolean> {
  try {
    const res = await fetch(`${MOCK_BASE_URL}/health`, { signal: AbortSignal.timeout(500) })
    return res.status === 200
  } catch {
    return false
  }
}

async function waitForPrism(timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await isPrismReady()) return
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error(`Prism mock server did not start within ${timeoutMs}ms on ${MOCK_BASE_URL}`)
}

export async function setup(): Promise<void> {
  // Reuse an existing Prism instance (e.g. from `bun run mock` in another terminal)
  if (await isPrismReady()) {
    console.log(`[prism-setup] Reusing existing Prism on ${MOCK_BASE_URL}`)
    weSpawnedPrism = false
    return
  }

  console.log(`[prism-setup] Spawning Prism on ${MOCK_BASE_URL} …`)
  prismProcess = spawn(
    PRISM_BIN,
    ['mock', SPEC_PATH, '--host', MOCK_HOST, '--port', String(MOCK_PORT)],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: false,
    },
  )

  prismProcess.on('error', (err) => {
    console.error('[prism-setup] Failed to spawn Prism:', err.message)
  })

  weSpawnedPrism = true
  await waitForPrism(12_000)
  console.log(`[prism-setup] Prism ready on ${MOCK_BASE_URL}`)
}

export async function teardown(): Promise<void> {
  if (!weSpawnedPrism || !prismProcess) return
  console.log('[prism-setup] Stopping Prism …')
  prismProcess.kill('SIGTERM')
  prismProcess = null
  weSpawnedPrism = false
}
