/**
 * SessionLive — Screen 2 (S02). Route: /sessions/:id
 *
 * Real-time view of one session. Composes Sprint 6 primitives + session-live sub-components.
 * Data: React Query (initial fetch) + useSSE per-session filter (live updates).
 *
 * Defensive cases:
 * - Session 404 → friendly "session ended or unknown" with back link
 * - Session ends mid-view → header status changes, feed stops, replay link shown
 * - SSE disconnects → "events may be incomplete — reconnecting" banner
 * - Long session (1000+ events) → limited to last 200 in useSSE
 */
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { client, CcmOfflineError, type Task, type Plan, type ToolCall } from '../api/client'
import { useSSE, type SseRawEvent } from '../hooks/useSSE'
import { qk } from '../lib/queryClient'

// ── Backfill helper ───────────────────────────────────────────────────────────

/** Convert a ToolCall DB row → SseRawEvent shape LiveFeed expects.
 *  Mirrors the server's SSE tool_call event payload: { toolName, status, input }.
 *  T95-FE-1: used to seed LiveFeed on mount with historical events. */
function toolCallToSseEvent(tc: ToolCall): SseRawEvent {
  return {
    id: tc.id,
    type: 'tool_call',
    data: {
      toolName: tc.toolName,
      status: tc.status,
      input: tc.input,
      output: tc.output,
      ...(tc.outputPreview != null ? { outputPreview: tc.outputPreview } : {}),
    },
    receivedAt: tc.createdAt,
  }
}
import { SessionHeader } from './session-live/SessionHeader'
import { SessionStats } from './session-live/SessionStats'
import { TaskKanban } from './session-live/TaskKanban'
import { PlanPanel } from './session-live/PlanPanel'
import { LiveFeed } from './session-live/LiveFeed'
import { ActiveToolIndicator, type ActiveTool } from './session-live/ActiveToolIndicator'
import { ActiveToolPanel } from './session-live/ActiveToolPanel'
import { Icon } from '../Shell'
import { SessionCardSkeleton } from '../components/skeletons/SessionCardSkeleton'
import { KanbanSkeleton } from '../components/skeletons/KanbanSkeleton'
import { LiveFeedSkeleton } from '../components/skeletons/LiveFeedSkeleton'

export function SessionLive() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const sessionId = id ?? ''

  // ── Session fetch ─────────────────────────────────────────────────────────
  const {
    data: sessionData,
    isLoading,
    error,
  } = useQuery({
    queryKey: qk.sessions.detail(sessionId),
    queryFn: async () => {
      const env = await client.sessions.get(sessionId)
      return env.data
    },
    enabled: sessionId.length > 0,
  })

  // ── Tasks fetch ───────────────────────────────────────────────────────────
  const { data: tasksData } = useQuery({
    queryKey: qk.sessions.tasks(sessionId),
    queryFn: async () => {
      const env = await client.sessions.tasks(sessionId)
      return env.data
    },
    enabled: sessionId.length > 0,
  })

  // ── Latest plan fetch ─────────────────────────────────────────────────────
  const { data: plansData } = useQuery({
    queryKey: qk.sessions.plans(sessionId),
    queryFn: async () => {
      const env = await client.sessions.plans(sessionId)
      return env.data
    },
    enabled: sessionId.length > 0,
  })

  // ── T95-FE-1: Backfill — fetch last 20 tool_calls on mount ──────────────────
  // Seeds LiveFeed immediately so "Waiting for first event…" never shows for existing sessions.
  const BACKFILL_LIMIT = 20
  const { data: backfillData } = useQuery({
    queryKey: ['sessions', sessionId, 'tool-calls', 'backfill'] as const,
    queryFn: async () => {
      // First call: get total count cheaply (limit=1)
      const probe = await client.sessions.recentToolCalls(sessionId, { limit: 1 })
      const total = probe.data.total
      if (total === 0) return [] as ToolCall[]
      // Fetch last BACKFILL_LIMIT rows by offsetting to the last page
      const offset = Math.max(0, total - BACKFILL_LIMIT)
      const res = await client.sessions.recentToolCalls(sessionId, {
        limit: BACKFILL_LIMIT,
        offset,
      })
      return res.data.items
    },
    enabled: sessionId.length > 0,
    staleTime: 30_000, // don't re-fetch on every render; SSE keeps feed live
  })

  // ── SSE subscription for this session ─────────────────────────────────────
  const { events, connected, dropped } = useSSE({
    filter: { session: sessionId },
    maxEvents: 200,
  })

  // ── T95-FE-1: Merge backfill + SSE events, deduplicate by id ─────────────
  // Backfill provides historical events; SSE appends new ones.
  // De-dupe: SSE may re-deliver events that arrived during the backfill fetch window.
  const mergedEvents: SseRawEvent[] = (() => {
    const seedEvents: SseRawEvent[] = (backfillData ?? []).map(toolCallToSseEvent)
    if (seedEvents.length === 0) return events
    // Build a set of SSE event ids for fast lookup
    const sseIds = new Set(events.map((e) => e.id).filter((id): id is string => id != null))
    // Keep seed events that are NOT already in SSE (de-dupe by id)
    const uniqueSeeds = seedEvents.filter((e) => e.id == null || !sseIds.has(e.id))
    // Merge: seeds first (historical, older) + SSE (newer/live), sorted by receivedAt
    return [...uniqueSeeds, ...events].sort((a, b) => a.receivedAt - b.receivedAt)
  })()

  // Invalidate task/plan cache on relevant SSE events
  useEffect(() => {
    const latest = events[events.length - 1]
    if (latest == null) return
    if (latest.type === 'task_changed') {
      void qc.invalidateQueries({ queryKey: qk.sessions.tasks(sessionId) })
    }
    if (latest.type === 'plan_changed') {
      void qc.invalidateQueries({ queryKey: qk.sessions.plans(sessionId) })
    }
  }, [events, sessionId, qc])

  // Refetch on dropped SSE events
  useEffect(() => {
    if (dropped > 0) {
      void qc.invalidateQueries({ queryKey: qk.sessions.detail(sessionId) })
    }
  }, [dropped, sessionId, qc])

  // ── Active tool state from SSE ────────────────────────────────────────────
  const [activeTool, setActiveTool] = useState<ActiveTool | null>(null)
  const [activeToolInput, setActiveToolInput] = useState<Record<string, unknown> | undefined>()
  const lastEvtCount = useRef(0)

  useEffect(() => {
    const newEvents = events.slice(lastEvtCount.current)
    lastEvtCount.current = events.length

    for (const evt of newEvents) {
      const top = (evt.data ?? {}) as Record<string, unknown>
      const p =
        top['payload'] != null && typeof top['payload'] === 'object'
          ? (top['payload'] as Record<string, unknown>)
          : top
      if (evt.type === 'tool_call') {
        const status = String(p['status'] ?? '')
        if (status === 'success' || status === 'error' || status === 'failed') {
          setActiveTool(null)
          setActiveToolInput(undefined)
        } else {
          const input = (p['toolInput'] ?? p['input']) as Record<string, unknown> | undefined
          const desc = input != null ? Object.values(input)[0]?.toString()?.slice(0, 80) : undefined
          setActiveTool({
            toolName: String(p['toolName'] ?? 'tool'),
            startedAt: Date.now(),
            ...(desc != null ? { description: desc } : {}),
          })
          setActiveToolInput(input)
        }
      }
    }
  }, [events])

  // ── 404 / error ───────────────────────────────────────────────────────────
  const is404 =
    error != null &&
    'status' in (error as unknown as { status?: number }) &&
    (error as unknown as { status: number }).status === 404
  const isOffline = error instanceof CcmOfflineError

  if (!isLoading && (is404 || (error != null && !isOffline))) {
    return (
      <div
        data-testid="session-not-found"
        style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: '12px' }}
      >
        <div style={{ fontSize: '14px', color: 'var(--err)' }}>Session not found or has ended.</div>
        <button
          onClick={() => navigate('/')}
          style={{
            alignSelf: 'flex-start',
            padding: '5px 12px',
            fontSize: '12px',
            background: 'var(--bg-3)',
            color: 'var(--ink-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          ← Back to dashboard
        </button>
      </div>
    )
  }

  const session = sessionData
  const tasks: Task[] = tasksData ?? []
  const latestPlan: Plan | null = plansData?.[0] ?? null

  // ── SSE disconnection banner ──────────────────────────────────────────────
  const showDisconnectBanner = connected === 'disconnected' || connected === 'failed'

  return (
    <div data-testid="screen-session-live" style={{ padding: '18px 22px 28px' }}>
      {/* SSE disconnect banner */}
      {showDisconnectBanner && (
        <div
          data-testid="sse-disconnect-banner"
          role="status"
          aria-live="polite"
          style={{
            padding: '6px 14px',
            marginBottom: '12px',
            background: 'var(--warn-soft)',
            border: '1px solid var(--warn)',
            borderRadius: 'var(--r-2)',
            fontSize: '11px',
            color: 'var(--warn)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          ⚠ Events may be incomplete — reconnecting to SSE stream…
        </div>
      )}

      {/* Loading state — skeletons match final layout to prevent jump */}
      {isLoading && (
        <div
          data-testid="session-live-loading"
          style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
        >
          <SessionCardSkeleton count={1} data-testid="session-header-skeleton" />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.1fr', gap: '14px' }}>
            <KanbanSkeleton data-testid="kanban-skeleton" />
            <LiveFeedSkeleton data-testid="live-feed-skeleton" />
          </div>
        </div>
      )}

      {session != null && (
        <>
          {/* Header */}
          <SessionHeader session={session} data-testid="session-header" />

          {/* Sprint 40 T40-3: 4-card stat strip (template s02 parity) */}
          <SessionStats session={session} tasks={tasks} data-testid="session-stats" />

          {/* T61D-1: Active tool full panel (replaces indicator) */}
          <ActiveToolPanel
            tool={activeTool}
            {...(activeToolInput != null ? { toolInput: activeToolInput } : {})}
          />
          {/* Keep compact indicator as collapsed-state fallback (hidden when panel shows) */}
          {activeTool != null && (
            <span style={{ display: 'none' }}>
              <ActiveToolIndicator tool={activeTool} data-testid="active-tool" />
            </span>
          )}

          {/* Main grid: tasks + live feed */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1.1fr',
              gap: '14px',
              marginBottom: '14px',
            }}
          >
            <TaskKanban tasks={tasks} data-testid="task-kanban" />
            <LiveFeed
              events={mergedEvents}
              sessionId={sessionId}
              connected={connected}
              data-testid="live-feed"
            />
          </div>

          {/* Plan panel */}
          <PlanPanel plan={latestPlan} data-testid="plan-panel" />
        </>
      )}
    </div>
  )
}
