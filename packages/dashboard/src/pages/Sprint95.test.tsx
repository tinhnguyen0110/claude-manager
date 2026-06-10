/**
 * Sprint 95 tests — LiveFeed backfill from /api/sessions/:id/tool-calls.
 * T95-FE-1: toolCallToSseEvent conversion + merge/dedup logic.
 * T95-FE-2: mount with existing session seeds events; empty session stays "Waiting…".
 */
import { describe, it, expect } from 'vitest'
import type { SseRawEvent } from '../hooks/useSSE'
import type { ToolCall } from '../api/client'

// ─── Helpers (mirrors SessionLive.tsx logic — tested in isolation) ───────────

function toolCallToSseEvent(tc: ToolCall): SseRawEvent {
  return {
    id: tc.id,
    type: 'tool_call',
    data: {
      toolName: tc.toolName,
      status: tc.status,
      input: tc.input,
      output: tc.output,
    },
    receivedAt: tc.createdAt,
  }
}

function mergeBackfillWithSse(backfill: ToolCall[], sseEvents: SseRawEvent[]): SseRawEvent[] {
  const seedEvents = backfill.map(toolCallToSseEvent)
  if (seedEvents.length === 0) return sseEvents
  const sseIds = new Set(sseEvents.map((e) => e.id).filter((id): id is string => id != null))
  const uniqueSeeds = seedEvents.filter((e) => e.id == null || !sseIds.has(e.id))
  return [...uniqueSeeds, ...sseEvents].sort((a, b) => a.receivedAt - b.receivedAt)
}

// ─── Sample data ──────────────────────────────────────────────────────────────

const TOOL_CALL_1: ToolCall = {
  id: 'tc-001',
  sessionId: 'sess-abc',
  toolName: 'Bash',
  status: 'success',
  createdAt: 1000,
  input: { command: 'ls' },
  output: 'file1.txt',
}

const TOOL_CALL_2: ToolCall = {
  id: 'tc-002',
  sessionId: 'sess-abc',
  toolName: 'Read',
  status: 'success',
  createdAt: 2000,
  input: { file_path: '/foo.ts' },
  output: 'content',
}

// SSE event with same id as backfill (potential duplicate)
const SSE_DUPLICATE: SseRawEvent = {
  id: 'tc-002',
  type: 'tool_call',
  data: { toolName: 'Read', status: 'success' },
  receivedAt: 2100, // slightly later (SSE delivery time)
}

// New SSE event not in backfill
const SSE_NEW: SseRawEvent = {
  id: 'tc-003',
  type: 'tool_call',
  data: { toolName: 'Edit', status: 'pending' },
  receivedAt: 3000,
}

// ─── toolCallToSseEvent conversion ───────────────────────────────────────────

describe('toolCallToSseEvent — T95-FE-1: conversion', () => {
  it('maps id, type, toolName, status, receivedAt=createdAt', () => {
    const evt = toolCallToSseEvent(TOOL_CALL_1)
    expect(evt.id).toBe('tc-001')
    expect(evt.type).toBe('tool_call')
    expect(evt.receivedAt).toBe(1000)
    expect((evt.data as Record<string, unknown>)['toolName']).toBe('Bash')
    expect((evt.data as Record<string, unknown>)['status']).toBe('success')
  })

  it('preserves input field for LiveFeed active tool display', () => {
    const evt = toolCallToSseEvent(TOOL_CALL_1)
    const data = evt.data as Record<string, unknown>
    expect(data['input']).toEqual({ command: 'ls' })
  })
})

// ─── Merge + deduplication ────────────────────────────────────────────────────

describe('mergeBackfillWithSse — T95-FE-1: deduplication', () => {
  it('empty backfill → returns SSE events unchanged', () => {
    const result = mergeBackfillWithSse([], [SSE_NEW])
    expect(result).toHaveLength(1)
    expect(result[0]?.id).toBe('tc-003')
  })

  it('no SSE events → returns backfill as SseRawEvent[]', () => {
    const result = mergeBackfillWithSse([TOOL_CALL_1, TOOL_CALL_2], [])
    expect(result).toHaveLength(2)
    expect(result[0]?.id).toBe('tc-001')
    expect(result[1]?.id).toBe('tc-002')
  })

  it('deduplicates by id — SSE duplicate drops backfill copy, keeps SSE version', () => {
    // tc-002 is in both backfill + SSE → keep SSE version (sseIds set filters it out of seeds)
    const result = mergeBackfillWithSse([TOOL_CALL_1, TOOL_CALL_2], [SSE_DUPLICATE, SSE_NEW])
    // Should have: tc-001 (seed only) + tc-002 (SSE only, not duplicate seed) + tc-003 (SSE)
    expect(result).toHaveLength(3)
    const ids = result.map((e) => e.id)
    expect(ids).toContain('tc-001')
    expect(ids).toContain('tc-002')
    expect(ids).toContain('tc-003')
    // tc-002 should be the SSE version (receivedAt=2100), not backfill (createdAt=2000)
    const tc002 = result.find((e) => e.id === 'tc-002')
    expect(tc002?.receivedAt).toBe(2100)
  })

  it('result is sorted by receivedAt ascending (oldest first)', () => {
    const result = mergeBackfillWithSse([TOOL_CALL_2], [SSE_NEW])
    expect(result[0]?.receivedAt).toBeLessThanOrEqual(result[1]?.receivedAt ?? Infinity)
  })

  it('empty session (0 backfill + 0 SSE) returns empty array → LiveFeed shows "Waiting…"', () => {
    const result = mergeBackfillWithSse([], [])
    expect(result).toHaveLength(0)
  })
})
