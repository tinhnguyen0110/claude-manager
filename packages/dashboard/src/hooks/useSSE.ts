/**
 * useSSE — React hook for Server-Sent Events consumption.
 *
 * Features:
 * - Auto-reconnect with exponential backoff (1s → 2s → 4s → ... → 30s max)
 * - Last-Event-ID cursor via EventSource.lastEventId (browser-native)
 * - Event filtering by session + type
 * - Backpressure: surfaces `dropped` count if server emits it
 * - Connection state: connecting | connected | disconnected | failed
 *
 * SSE auth: /sse is public in v1 (loopback-only per openapi.yaml). Token
 * header injection requires fetch-stream, deferred to Sprint 11 auth hardening.
 *
 * @example
 * const { events, connected, dropped } = useSSE({ filter: { type: ['session.update'] } })
 */

import { useCallback, useEffect, useRef, useState } from 'react'

// ─── Types ────────────────────────────────────────────────────────────────────

export type SseState = 'connecting' | 'connected' | 'disconnected' | 'failed'

export interface SseRawEvent {
  id: string | null
  type: string
  data: unknown
  receivedAt: number
}

export interface UseSSEOptions {
  baseUrl?: string
  filter?: {
    session?: string
    type?: string[]
  }
  /** Manual cursor override (Last-Event-ID). Browser uses lastEventId automatically. */
  cursor?: number
  /** Max events to keep in memory. Oldest dropped when exceeded. Default: 200 */
  maxEvents?: number
  /** Disable auto-connect (useful for tests). Default: true */
  enabled?: boolean
}

export interface UseSSEResult {
  events: SseRawEvent[]
  connected: SseState
  dropped: number
  lastEventId: string | null
}

// ─── Backoff helper ───────────────────────────────────────────────────────────

const BACKOFF_MIN_MS = 1_000
const BACKOFF_MAX_MS = 30_000

function calcBackoff(attempt: number): number {
  return Math.min(BACKOFF_MIN_MS * 2 ** attempt, BACKOFF_MAX_MS)
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

const DEFAULT_BASE_URL = 'http://127.0.0.1:3456'
const DEFAULT_MAX_EVENTS = 200

export function useSSE(options: UseSSEOptions = {}): UseSSEResult {
  const {
    baseUrl = DEFAULT_BASE_URL,
    filter,
    cursor,
    maxEvents = DEFAULT_MAX_EVENTS,
    enabled = true,
  } = options

  const [state, setState] = useState<SseState>('connecting')
  const [events, setEvents] = useState<SseRawEvent[]>([])
  const [dropped, setDropped] = useState(0)
  const [lastEventId, setLastEventId] = useState<string | null>(null)

  const esRef = useRef<EventSource | null>(null)
  const attemptRef = useRef(0)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const buildUrl = useCallback((): string => {
    const url = new URL(`${baseUrl}/sse`)
    if (filter?.session != null) url.searchParams.set('session', filter.session)
    if (filter?.type != null) url.searchParams.set('type', filter.type.join(','))
    if (cursor != null) {
      // For EventSource, Last-Event-ID via URL is a fallback when native isn't available
      url.searchParams.set('cursor', String(cursor))
    }
    return url.toString()
  }, [baseUrl, filter?.session, filter?.type?.join(','), cursor]) // eslint-disable-line react-hooks/exhaustive-deps

  const connect = useCallback(() => {
    if (esRef.current != null) {
      esRef.current.close()
      esRef.current = null
    }

    setState('connecting')

    const es = new EventSource(buildUrl())
    esRef.current = es

    es.onopen = () => {
      setState('connected')
      attemptRef.current = 0 // reset backoff on successful connection
    }

    es.onerror = () => {
      setState('disconnected')
      es.close()
      esRef.current = null

      // Exponential backoff reconnect
      const delay = calcBackoff(attemptRef.current)
      attemptRef.current += 1

      retryTimerRef.current = setTimeout(() => {
        connect()
      }, delay)
    }

    // Handle all named event types
    const handleEvent = (e: MessageEvent) => {
      // Parse data safely
      let parsed: unknown = e.data
      try {
        parsed = JSON.parse(e.data as string)
      } catch {
        // Keep raw string if not JSON
      }

      // Check for server-signaled dropped count
      if (
        parsed != null &&
        typeof parsed === 'object' &&
        'dropped' in parsed &&
        typeof (parsed as { dropped: unknown }).dropped === 'number'
      ) {
        setDropped((d) => d + (parsed as { dropped: number }).dropped)
      }

      const eventId = e.lastEventId || null
      if (eventId != null) setLastEventId(eventId)

      const rawEvent: SseRawEvent = {
        id: eventId,
        type: e.type,
        data: parsed,
        receivedAt: Date.now(),
      }

      setEvents((prev) => {
        const next = [...prev, rawEvent]
        // Trim to maxEvents (oldest first)
        return next.length > maxEvents ? next.slice(next.length - maxEvents) : next
      })
    }

    // Listen to all message types (spec uses named events for each type)
    es.onmessage = handleEvent as EventListener

    // Named event types from the SseEvent schema
    const namedEvents = [
      'session_started',
      'session_ended',
      'session.updated',
      'task_changed',
      'task.updated',
      'task_changed',
      'plan.created',
      'plan.updated',
      'tool_call',
      'tool_call',
      'settings.changed',
      'provider.changed',
      'config.changed',
      'ping',
    ]
    for (const evtName of namedEvents) {
      es.addEventListener(evtName, handleEvent as EventListener)
    }

    return () => {
      for (const evtName of namedEvents) {
        es.removeEventListener(evtName, handleEvent as EventListener)
      }
    }
  }, [buildUrl, maxEvents])

  useEffect(() => {
    if (!enabled) return

    const cleanup = connect()

    return () => {
      cleanup?.()
      if (retryTimerRef.current != null) {
        clearTimeout(retryTimerRef.current)
        retryTimerRef.current = null
      }
      if (esRef.current != null) {
        esRef.current.close()
        esRef.current = null
      }
      setState('disconnected')
    }
  }, [connect, enabled])

  return { events, connected: state, dropped, lastEventId }
}
