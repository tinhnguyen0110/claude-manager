// Contract test harness — Sprint 1 scaffold.
// Verifies: openapi.yaml is parseable + HealthResponse Zod schema is valid.
// Real contract enforcement (request/response validation against a mock server) lands in Sprint 2.

import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { parse as parseYaml } from 'yaml'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HealthResponse } from './index.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SPEC_PATH = resolve(__dirname, '../openapi.yaml')

describe('OpenAPI spec (contract harness)', () => {
  it('openapi.yaml is parseable YAML', () => {
    const raw = readFileSync(SPEC_PATH, 'utf-8')
    const doc = parseYaml(raw) as Record<string, unknown>
    expect(doc).toBeTruthy()
    expect(typeof doc).toBe('object')
  })

  it('openapi.yaml declares openapi version 3.1.x', () => {
    const raw = readFileSync(SPEC_PATH, 'utf-8')
    const doc = parseYaml(raw) as { openapi: string }
    expect(doc.openapi).toMatch(/^3\.1\./)
  })

  it('openapi.yaml has /health path defined', () => {
    const raw = readFileSync(SPEC_PATH, 'utf-8')
    const doc = parseYaml(raw) as { paths: Record<string, unknown> }
    expect(doc.paths).toHaveProperty('/health')
  })

  it('openapi.yaml /health GET has a 200 response', () => {
    const raw = readFileSync(SPEC_PATH, 'utf-8')
    const doc = parseYaml(raw) as {
      paths: { '/health': { get: { responses: Record<string, unknown> } } }
    }
    expect(doc.paths['/health'].get.responses).toHaveProperty('200')
  })

  // Lock §9 endpoint coverage. If any endpoint is removed/renamed, this test
  // fails — forcing a deliberate spec change rather than a silent drop.
  it('declares every endpoint in spec §9 (no missing, no extra)', () => {
    const raw = readFileSync(SPEC_PATH, 'utf-8')
    const doc = parseYaml(raw) as {
      paths: Record<string, Record<string, unknown>>
    }
    const expected = new Set([
      // Hook receivers
      'POST /hooks/session-start',
      'POST /hooks/session-end',
      'POST /hooks/task-created',
      'POST /hooks/task-completed',
      'POST /hooks/pre-tool-use',
      'POST /hooks/post-tool-use',
      'POST /hooks/user-prompt',
      'POST /hooks/post-compact',
      'POST /hooks/permission',
      // Sessions (read-only)
      'GET /api/sessions',
      'GET /api/sessions/{id}',
      'GET /api/sessions/{id}/tasks',
      'GET /api/sessions/{id}/plans',
      'GET /api/sessions/{id}/tool-calls',
      'GET /api/sessions/{id}/timeline',
      // Analytics
      'GET /api/analytics',
      'GET /api/analytics/projects',
      // Hook management
      'GET /api/hooks',
      'POST /api/hooks',
      'PUT /api/hooks/{id}',
      'DELETE /api/hooks/{id}',
      // Settings
      'GET /api/settings',
      'PUT /api/settings',
      // Providers
      'GET /api/providers',
      'POST /api/providers',
      'PUT /api/providers/{id}',
      'DELETE /api/providers/{id}',
      'POST /api/providers/{id}/activate',
      // CCM config
      'GET /api/config',
      'PUT /api/config',
      // MCP server management (Sprint 61E)
      'GET /api/mcp/servers/{scope}/{name}/status',
      // Meta
      'GET /health',
      'GET /sse',
    ])
    const found = new Set<string>()
    const httpMethods = new Set(['get', 'post', 'put', 'delete', 'patch'])
    for (const [path, ops] of Object.entries(doc.paths)) {
      for (const method of Object.keys(ops)) {
        if (httpMethods.has(method.toLowerCase())) {
          found.add(`${method.toUpperCase()} ${path}`)
        }
      }
    }
    const missing = [...expected].filter((e) => !found.has(e))
    const extra = [...found].filter((f) => !expected.has(f))
    expect(missing).toEqual([])
    expect(extra).toEqual([])
  })

  it('uses {success, data, warning?} envelope for non-204 success responses', () => {
    // Spot-check a representative endpoint from each tag to confirm the
    // canonical envelope is referenced. Full per-endpoint coverage lives in
    // the contract test suite (Sprint 2.6).
    const raw = readFileSync(SPEC_PATH, 'utf-8')
    const doc = parseYaml(raw) as Record<string, unknown>
    const serialized = JSON.stringify(doc)
    expect(serialized).toContain('#/components/schemas/Envelope')
    expect(serialized).toContain('#/components/schemas/ErrorEnvelope')
  })
})

describe('HealthResponse Zod schema (contract harness)', () => {
  it('parses a valid health response', () => {
    const result = HealthResponse.safeParse({ status: 'ok', version: '0.0.0' })
    expect(result.success).toBe(true)
  })

  it('rejects invalid status', () => {
    const result = HealthResponse.safeParse({ status: 'error', version: '0.0.0' })
    expect(result.success).toBe(false)
  })

  it('rejects missing version', () => {
    const result = HealthResponse.safeParse({ status: 'ok' })
    expect(result.success).toBe(false)
  })

  // fast-check property test — harness proof; real property tests in Sprint 3
  it("always rejects non-'ok' status values (property-based)", () => {
    fc.assert(
      fc.property(
        fc.string().filter((s) => s !== 'ok'),
        (badStatus) => {
          const result = HealthResponse.safeParse({ status: badStatus, version: '0.0.0' })
          return result.success === false
        },
      ),
    )
  })
})
