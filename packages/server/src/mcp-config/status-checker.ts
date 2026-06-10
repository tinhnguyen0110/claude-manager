/**
 * Sprint 61E T61E-1b/1c — MCP server live status checker.
 *
 * Probes an MCP server by running the JSON-RPC initialize + tools/list handshake.
 * Supports stdio and http/sse transports.
 *
 * MCP protocol sequence (per https://modelcontextprotocol.io/docs/concepts/architecture):
 *   1. initialize   (client → server)
 *   2. notifications/initialized  (client → server, notification — no response expected)
 *   3. tools/list   (client → server)
 *
 * Results are cached per (scope, name) with a 30 s TTL to avoid process-spawning
 * on every FE render. Cache is scoped inside a closure (no module-level global)
 * so integration tests using fresh createApp() instances get a clean cache.
 */

import { spawn } from 'node:child_process'
import type { McpServerEntry } from './manager.js'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface McpStatusResult {
  status: 'connected' | 'error' | 'disabled'
  toolsCount: number
  latencyMs: number | null
  errorMessage?: string
  checkedAt: number
}

// ─── JSON-RPC helpers ─────────────────────────────────────────────────────────

function makeInitialize(id: number): string {
  return (
    JSON.stringify({
      jsonrpc: '2.0',
      id,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'ccm-status-checker', version: '1.0.0' },
      },
    }) + '\n'
  )
}

function makeInitializedNotification(): string {
  return JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n'
}

function makeToolsList(id: number): string {
  return JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/list' }) + '\n'
}

// ─── Disabled detection ───────────────────────────────────────────────────────

/**
 * Returns true if the server config is incomplete/invalid — no probe attempted.
 * - stdio: missing or empty command
 * - http/sse: missing or empty url
 */
export function isDisabled(entry: McpServerEntry): boolean {
  if (entry.type === 'stdio') {
    return !entry.command || entry.command.trim().length === 0
  }
  // http or sse
  return !entry.url || entry.url.trim().length === 0
}

// ─── stdio prober ─────────────────────────────────────────────────────────────

/**
 * Spawn the stdio process, run the MCP handshake, measure latency.
 * Always kills the process after the probe (success or failure).
 * Timeout: 5 s.
 */
async function probeStdio(entry: McpServerEntry): Promise<McpStatusResult> {
  const startMs = Date.now()

  return new Promise((resolve) => {
    const command = entry.command!
    const args = entry.args ?? []
    const env = { ...process.env, ...(entry.env ?? {}) }

    let proc: ReturnType<typeof spawn> | null = null
    let settled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    let buffer = ''

    function cleanup() {
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      if (proc !== null) {
        try {
          proc.kill('SIGKILL')
          proc.unref()
        } catch {
          // already dead
        }
        proc = null
      }
    }

    function settle(result: McpStatusResult) {
      if (settled) return
      settled = true
      cleanup()
      resolve(result)
    }

    // Timeout guard
    timer = setTimeout(() => {
      settle({
        status: 'error',
        toolsCount: 0,
        latencyMs: null,
        errorMessage: 'Initialization timeout (5s)',
        checkedAt: Date.now(),
      })
    }, 5000)

    try {
      proc = spawn(command, args, {
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
      })
    } catch (err) {
      settle({
        status: 'error',
        toolsCount: 0,
        latencyMs: null,
        errorMessage: `Spawn failed: ${(err as Error).message}`,
        checkedAt: Date.now(),
      })
      return
    }

    proc.on('error', (err) => {
      settle({
        status: 'error',
        toolsCount: 0,
        latencyMs: null,
        errorMessage: `Process error: ${err.message}`,
        checkedAt: Date.now(),
      })
    })

    // State machine: waiting for initialize response, then tools/list response
    let state: 'await-init' | 'await-tools' = 'await-init'
    let initializeReceived = false

    proc.stdout?.on('data', (chunk: Buffer) => {
      buffer += chunk.toString()
      // JSON-RPC messages are newline-delimited
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? '' // keep incomplete last line

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed) continue
        let msg: Record<string, unknown>
        try {
          msg = JSON.parse(trimmed) as Record<string, unknown>
        } catch {
          continue // skip malformed lines
        }

        if (state === 'await-init' && msg['id'] === 1) {
          // initialize response received
          initializeReceived = true
          state = 'await-tools'
          // Send initialized notification + tools/list
          try {
            proc?.stdin?.write(makeInitializedNotification())
            proc?.stdin?.write(makeToolsList(2))
          } catch {
            // stdin closed — process died
          }
        } else if (state === 'await-tools' && msg['id'] === 2 && initializeReceived) {
          // tools/list response received
          const result = msg['result'] as Record<string, unknown> | undefined
          const tools = Array.isArray(result?.['tools']) ? result!['tools'] : []
          const latencyMs = Date.now() - startMs
          settle({
            status: 'connected',
            toolsCount: tools.length,
            latencyMs,
            checkedAt: Date.now(),
          })
        }
      }
    })

    proc.on('close', () => {
      if (!settled) {
        settle({
          status: 'error',
          toolsCount: 0,
          latencyMs: null,
          errorMessage: 'Process exited before handshake completed',
          checkedAt: Date.now(),
        })
      }
    })

    // Send initialize request
    try {
      proc.stdin?.write(makeInitialize(1))
    } catch (err) {
      settle({
        status: 'error',
        toolsCount: 0,
        latencyMs: null,
        errorMessage: `Failed to write to process stdin: ${(err as Error).message}`,
        checkedAt: Date.now(),
      })
    }
  })
}

// ─── HTTP/SSE prober ──────────────────────────────────────────────────────────

/**
 * POST the MCP initialize + tools/list sequence to the configured HTTP URL.
 * Timeout: 5 s total.
 * Per spec, POST to the configured URL directly.
 */
async function probeHttp(entry: McpServerEntry): Promise<McpStatusResult> {
  const url = entry.url!
  const startMs = Date.now()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }

  // Forward any configured headers (Authorization, etc.)
  if (entry.env) {
    // env is not HTTP headers — headers would need to be stored differently.
    // For now, no custom headers from env (HTTP headers are not yet in McpServerConfig).
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)

  try {
    // Step 1: initialize
    const initRes = await fetch(url, {
      method: 'POST',
      headers,
      body: makeInitialize(1),
      signal: controller.signal,
    })

    if (!initRes.ok) {
      clearTimeout(timer)
      return {
        status: 'error',
        toolsCount: 0,
        latencyMs: null,
        errorMessage: `HTTP ${initRes.status}: ${initRes.statusText}`,
        checkedAt: Date.now(),
      }
    }

    // Step 2: tools/list
    const toolsRes = await fetch(url, {
      method: 'POST',
      headers,
      body: makeToolsList(2),
      signal: controller.signal,
    })

    clearTimeout(timer)
    const latencyMs = Date.now() - startMs

    if (!toolsRes.ok) {
      return {
        status: 'error',
        toolsCount: 0,
        latencyMs,
        errorMessage: `HTTP ${toolsRes.status} on tools/list: ${toolsRes.statusText}`,
        checkedAt: Date.now(),
      }
    }

    let toolsCount = 0
    try {
      const body = (await toolsRes.json()) as Record<string, unknown>
      const result = body['result'] as Record<string, unknown> | undefined
      const tools = result?.['tools']
      if (Array.isArray(tools)) toolsCount = tools.length
    } catch {
      // Couldn't parse tools — still connected
    }

    return {
      status: 'connected',
      toolsCount,
      latencyMs,
      checkedAt: Date.now(),
    }
  } catch (err) {
    clearTimeout(timer)
    const msg = (err as Error).message ?? String(err)
    const isTimeout = msg.includes('abort') || msg.includes('timeout')
    const isRefused =
      msg.toLowerCase().includes('refused') || msg.toLowerCase().includes('econnrefused')
    return {
      status: 'error',
      toolsCount: 0,
      latencyMs: null,
      errorMessage: isTimeout
        ? 'Initialization timeout (5s)'
        : isRefused
          ? 'Connection refused'
          : msg,
      checkedAt: Date.now(),
    }
  }
}

// ─── Cache + public API ───────────────────────────────────────────────────────

const CACHE_TTL_MS = 30_000

interface CacheEntry {
  result: McpStatusResult
  expiresAt: number
}

/**
 * Creates a status checker with an isolated 30s result cache.
 * Returns a factory function — each call to mountMcpServersRoutes gets its own
 * cache, preventing leaks between integration test runs.
 */
export function createMcpStatusChecker() {
  const cache = new Map<string, CacheEntry>()

  async function checkStatus(entry: McpServerEntry): Promise<McpStatusResult> {
    const key = `${entry.scope}-${entry.name}`
    const now = Date.now()
    const cached = cache.get(key)
    if (cached && cached.expiresAt > now) {
      return cached.result
    }

    let result: McpStatusResult

    if (isDisabled(entry)) {
      result = {
        status: 'disabled',
        toolsCount: 0,
        latencyMs: null,
        checkedAt: now,
      }
    } else if (entry.type === 'stdio') {
      try {
        result = await probeStdio(entry)
      } catch (err) {
        result = {
          status: 'error',
          toolsCount: 0,
          latencyMs: null,
          errorMessage: `Unexpected error: ${(err as Error).message}`,
          checkedAt: Date.now(),
        }
      }
    } else {
      // http or sse
      try {
        result = await probeHttp(entry)
      } catch (err) {
        result = {
          status: 'error',
          toolsCount: 0,
          latencyMs: null,
          errorMessage: `Unexpected error: ${(err as Error).message}`,
          checkedAt: Date.now(),
        }
      }
    }

    cache.set(key, { result, expiresAt: now + CACHE_TTL_MS })
    return result
  }

  return { checkStatus }
}
