/**
 * Shared contract-test helpers — Sprint 2 (T15).
 *
 * Prism is managed by the Vitest globalSetup in prism-global-setup.ts.
 * Each test suite calls `bootMockServer()` in beforeAll to wait for connectivity,
 * and `teardownMockServer()` in afterAll (no-op — global teardown kills Prism).
 *
 * Key design decisions:
 *  - Prism runs with --dynamic --seed 42 → deterministic success: true for all GETs
 *  - /api/* requests include Authorization: Bearer test-token (Prism validates presence)
 *  - /hooks/* requests omit Authorization (security: [] per spec)
 */

import { expect } from 'vitest'

// ─── Prism connection constants ───────────────────────────────────────────────
// Must match prism-global-setup.ts. Override with env vars for CI flexibility.
export const MOCK_PORT = Number(process.env['CCM_MOCK_PORT'] ?? 4010)
export const MOCK_HOST = process.env['CCM_MOCK_HOST'] ?? '127.0.0.1'
export const MOCK_BASE_URL = process.env['CCM_MOCK_URL'] ?? `http://${MOCK_HOST}:${MOCK_PORT}`

// ─── Types ───────────────────────────────────────────────────────────────────

/** Standard CCM success envelope — Gate 1 requirement. */
export interface SuccessEnvelope<T = unknown> {
  success: true
  data: T
  warning?: string
}

/** Error code enum — must match openapi.yaml ErrorDetails.code enum exactly. */
export type ErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'validation_failed'
  | 'rate_limited'
  | 'internal'
  | 'hook_payload_invalid'
  | 'settings_locked'
  | 'provider_active'

/** Standard CCM error envelope — Gate 1 requirement. */
export interface ErrorEnvelope {
  success: false
  error: {
    code: ErrorCode
    message: string
    fieldErrors?: Array<{
      path: Array<string | number>
      message: string
      code?: string
    }>
  }
  warning?: string
}

export type CcmEnvelope<T = unknown> = SuccessEnvelope<T> | ErrorEnvelope

// ─── Mock server lifecycle ────────────────────────────────────────────────────

/**
 * Wait for the Prism mock server to be reachable.
 * Prism is spawned by the Vitest globalSetup (prism-global-setup.ts).
 * Call this in `beforeAll` of each contract test suite.
 *
 * NOTE: No parameters — Vitest 4 treats functions with default params as fixtures.
 */
export async function bootMockServer(): Promise<void> {
  const TIMEOUT_MS = 10_000
  const deadline = Date.now() + TIMEOUT_MS
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${MOCK_BASE_URL}/health`, {
        signal: AbortSignal.timeout(500),
      })
      if (res.status === 200) return
    } catch {
      // Not ready yet — wait and retry
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error(`Prism not reachable at ${MOCK_BASE_URL} after ${TIMEOUT_MS}ms`)
}

/**
 * No-op — Prism teardown is handled by globalSetup.
 * Kept as a hook for future use (e.g. resetting Prism state between suites).
 */
export async function teardownMockServer(): Promise<void> {
  // Global teardown in prism-global-setup.ts handles kill
}

// ─── HTTP helpers ─────────────────────────────────────────────────────────────

/** Bearer token used for all /api/* requests (Prism validates presence only). */
const AUTH_HEADER = { Authorization: 'Bearer test-token' } as const

/**
 * Fetch against the mock server.
 * Automatically adds:
 *  - Content-Type: application/json
 *  - Authorization: Bearer test-token for /api/* paths
 *  - Prefer: code=200 for GET requests to /api/* (forces Prism to use 200 response)
 * Hook endpoints (/hooks/*) skip Authorization per openapi.yaml security: [].
 */
export async function mockFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const isApiPath = path.startsWith('/api/')
  const isGet = !init.method || init.method.toUpperCase() === 'GET'
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (isApiPath) headers.set('Authorization', AUTH_HEADER.Authorization)
  // Force Prism to select 200 response for GET requests (otherwise it picks randomly)
  if (isApiPath && isGet) headers.set('Prefer', 'code=200')
  // Allow caller to override headers
  const callerHeaders = init.headers ? new Headers(init.headers as HeadersInit) : new Headers()
  callerHeaders.forEach((v, k) => headers.set(k, v))

  return fetch(`${MOCK_BASE_URL}${path}`, { ...init, headers })
}

/** POST helper: JSON body, correct headers. */
export async function mockPost(
  path: string,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<Response> {
  return mockFetch(path, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: extraHeaders,
  })
}

/** PUT helper: JSON body, correct headers. */
export async function mockPut(
  path: string,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<Response> {
  return mockFetch(path, {
    method: 'PUT',
    body: JSON.stringify(body),
    headers: extraHeaders,
  })
}

// ─── Envelope assertions ──────────────────────────────────────────────────────

/**
 * Assert response is a valid CCM success envelope.
 * Gate 1 requirement: `{success: true, data: <any>}`.
 */
export async function expectSuccessEnvelope(
  res: Response,
  expectedStatus = 200,
): Promise<SuccessEnvelope> {
  expect(res.status).toBe(expectedStatus)
  const body = (await res.json()) as SuccessEnvelope
  expect(body.success).toBe(true)
  expect(body).toHaveProperty('data')
  if (body.warning !== undefined) {
    expect(typeof body.warning).toBe('string')
  }
  return body
}

const VALID_ERROR_CODES: ErrorCode[] = [
  'bad_request',
  'unauthorized',
  'forbidden',
  'not_found',
  'validation_failed',
  'rate_limited',
  'internal',
  'hook_payload_invalid',
  'settings_locked',
  'provider_active',
]

/**
 * Assert response is a valid CCM error envelope.
 * Gate 1 requirement: `{success: false, error: {code (enum), message}}`.
 */
export async function expectErrorEnvelope(
  res: Response,
  expectedStatus: number,
): Promise<ErrorEnvelope> {
  expect(res.status).toBe(expectedStatus)
  const body = (await res.json()) as ErrorEnvelope
  expect(body.success).toBe(false)
  expect(body.error).toBeDefined()
  expect(VALID_ERROR_CODES).toContain(body.error.code)
  expect(typeof body.error.message).toBe('string')
  expect(body.error.message.length).toBeGreaterThan(0)
  return body
}

/**
 * Assert response status is within the allowed Gate 1 status codes.
 */
export function expectStatusCodes(res: Response, allowedCodes: number[]): void {
  expect(allowedCodes).toContain(res.status)
}

// ─── Fixture builders ─────────────────────────────────────────────────────────

const CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'

/** Generate a short random ID for test data isolation. */
export function randomId(prefix = 'test'): string {
  const suffix = Array.from(
    { length: 8 },
    () => CHARS[Math.floor(Math.random() * CHARS.length)],
  ).join('')
  return `${prefix}-${suffix}`
}

/** ISO timestamp for the current instant. */
export function now(): string {
  return new Date().toISOString()
}

/**
 * Minimal valid HookPayloadBase (sessionId required by all 9 hook receivers).
 * Per openapi.yaml: HookPayloadBase.sessionId is minLength:1, maxLength:128.
 */
export function hookBasePayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { sessionId: randomId('sess'), atMs: Date.now(), ...overrides }
}

/** Minimal valid SessionStartPayload. */
export function sessionStartPayload(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return hookBasePayload({ logLevel: 'standard', ...overrides })
}

/** Minimal valid TaskHookPayload (task-created + task-completed). */
export function taskHookPayload(
  status: 'pending' | 'in_progress' | 'blocked' | 'done' | 'deleted' = 'done',
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return hookBasePayload({
    task: { id: randomId('task'), title: 'Test task', status },
    ...overrides,
  })
}

/** Minimal valid PreToolUsePayload. */
export function preToolUsePayload(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return hookBasePayload({ toolName: 'Bash', ...overrides })
}

/** Minimal valid PostToolUsePayload. */
export function postToolUsePayload(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return hookBasePayload({ toolName: 'Bash', status: 'success', durationMs: 42, ...overrides })
}

/**
 * Minimal valid ProviderProfileCreate payload.
 * Required: [name, providerType, authType, modelMappings, scope].
 */
export function providerPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: randomId('provider'),
    providerType: 'anthropic',
    authType: 'api_key',
    authValue: 'sk-test-key',
    modelMappings: {
      sonnet: 'claude-sonnet-4-5',
      opus: 'claude-opus-4-5',
      haiku: 'claude-haiku-4-5',
    },
    scope: 'global',
    ...overrides,
  }
}

/**
 * Minimal valid HookDefinitionCreate payload.
 * Required: [name, triggerEvent, executionType, actionType].
 */
export function hookDefPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: randomId('hook'),
    triggerEvent: 'session-start',
    executionType: 'script',
    actionType: 'observe',
    ...overrides,
  }
}

/** Legacy alias. */
export const hookPayload = hookBasePayload
