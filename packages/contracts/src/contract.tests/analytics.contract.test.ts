/**
 * Contract tests — Analytics endpoint
 *
 * Covered:
 *   GET /api/analytics   — cross-session aggregates (Screen 12)
 *
 * Response shape: AnalyticsSummary {
 *   totals: {sessions, tokensInput, tokensOutput, costEstimate, hooksActive},
 *   tokenSeries: [{bucketMs, tokensIn, tokensOut}],
 *   toolDistribution: [{toolName, count}]
 * }
 *
 * Gate 1 status codes: 200, 401, 422.
 * Auth: required.
 */

import { describe, it, beforeAll, afterAll, expect } from 'vitest'
import { bootMockServer, teardownMockServer, mockFetch, expectSuccessEnvelope } from './_helpers.js'

beforeAll(bootMockServer)
afterAll(teardownMockServer)

describe('GET /api/analytics', () => {
  it('returns 200 + success envelope with AnalyticsSummary data shape', async () => {
    const res = await mockFetch('/api/analytics')
    const body = await expectSuccessEnvelope(res, 200)
    const data = body.data as {
      totals: {
        sessions: number
        tokensInput: number
        tokensOutput: number
        costEstimate: number
        hooksActive: number
      }
      tokenSeries: Array<{ bucketMs: number; tokensIn: number; tokensOut: number }>
      toolDistribution: Array<{ toolName: string; count: number }>
    }

    // totals — all required, all numeric >= 0
    expect(typeof data.totals).toBe('object')
    expect(typeof data.totals.sessions).toBe('number')
    expect(data.totals.sessions).toBeGreaterThanOrEqual(0)
    expect(typeof data.totals.tokensInput).toBe('number')
    expect(data.totals.tokensInput).toBeGreaterThanOrEqual(0)
    expect(typeof data.totals.tokensOutput).toBe('number')
    expect(data.totals.tokensOutput).toBeGreaterThanOrEqual(0)
    expect(typeof data.totals.costEstimate).toBe('number')
    expect(data.totals.costEstimate).toBeGreaterThanOrEqual(0)
    expect(typeof data.totals.hooksActive).toBe('number')
    expect(data.totals.hooksActive).toBeGreaterThanOrEqual(0)

    // tokenSeries — array (may be empty)
    expect(Array.isArray(data.tokenSeries)).toBe(true)
    for (const bucket of data.tokenSeries) {
      expect(typeof bucket.bucketMs).toBe('number')
      expect(typeof bucket.tokensIn).toBe('number')
      expect(typeof bucket.tokensOut).toBe('number')
    }

    // toolDistribution — array (may be empty)
    expect(Array.isArray(data.toolDistribution)).toBe(true)
    for (const entry of data.toolDistribution) {
      expect(typeof entry.toolName).toBe('string')
      expect(entry.toolName.length).toBeGreaterThan(0)
      expect(typeof entry.count).toBe('number')
      expect(entry.count).toBeGreaterThanOrEqual(0)
    }
  })

  it.todo('?sinceMs= and ?untilMs= narrow the time window')
  it.todo('?projectPath= filters aggregates to a single project')
  it.todo('requires auth — unauthenticated returns 401 error envelope')
})
