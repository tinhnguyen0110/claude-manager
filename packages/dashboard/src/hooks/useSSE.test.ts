/**
 * useSSE tests — Sprint 6 / T34.
 *
 * jsdom does not implement EventSource; we use a manual mock that simulates
 * the browser EventSource API so we can test connection state and event delivery.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useSSE, type SseState } from './useSSE'

// ─── EventSource mock ─────────────────────────────────────────────────────────

type EventHandler = ((e: MessageEvent) => void) | null

class MockEventSource {
  static instances: MockEventSource[] = []

  readonly url: string
  onopen: (() => void) | null = null
  onerror: (() => void) | null = null
  onmessage: EventHandler = null
  readonly OPEN = 1
  readonly CLOSED = 2
  readyState: number = 0
  lastEventId = ''

  private listeners: Map<string, EventHandler[]> = new Map()

  constructor(url: string) {
    this.url = url
    MockEventSource.instances.push(this)
  }

  addEventListener(type: string, handler: EventHandler) {
    if (handler == null) return
    const existing = this.listeners.get(type) ?? []
    this.listeners.set(type, [...existing, handler])
  }

  removeEventListener(type: string, handler: EventHandler) {
    const existing = this.listeners.get(type) ?? []
    this.listeners.set(
      type,
      existing.filter((h) => h !== handler),
    )
  }

  close() {
    this.readyState = this.CLOSED
  }

  /** Test helper: simulate receiving a named event */
  simulateEvent(type: string, data: unknown, id?: string) {
    const handlers = this.listeners.get(type) ?? []
    const event = {
      type,
      data: JSON.stringify(data),
      lastEventId: id ?? '',
    } as MessageEvent
    for (const h of handlers) {
      h?.(event)
    }
    if (this.onmessage != null && type === 'message') {
      this.onmessage(event)
    }
  }

  /** Test helper: simulate successful connection */
  simulateOpen() {
    this.readyState = this.OPEN
    this.onopen?.()
  }

  /** Test helper: simulate connection error */
  simulateError() {
    this.onerror?.()
  }
}

// ─── Setup ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  MockEventSource.instances = []
  vi.stubGlobal('EventSource', MockEventSource)
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  MockEventSource.instances = []
})

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('useSSE — connection state', () => {
  it('starts in "connecting" state', () => {
    const { result } = renderHook(() => useSSE({ baseUrl: 'http://localhost:3456' }))
    expect(result.current.connected).toBe<SseState>('connecting')
  })

  it('transitions to "connected" on open event', () => {
    const { result } = renderHook(() => useSSE({ baseUrl: 'http://localhost:3456' }))

    act(() => {
      MockEventSource.instances[0]?.simulateOpen()
    })

    expect(result.current.connected).toBe<SseState>('connected')
  })

  it('transitions to "disconnected" on error event', () => {
    const { result } = renderHook(() => useSSE({ baseUrl: 'http://localhost:3456' }))

    act(() => {
      MockEventSource.instances[0]?.simulateOpen()
    })
    act(() => {
      MockEventSource.instances[0]?.simulateError()
    })

    expect(result.current.connected).toBe<SseState>('disconnected')
  })

  it('does not connect when enabled=false', () => {
    renderHook(() => useSSE({ baseUrl: 'http://localhost:3456', enabled: false }))
    expect(MockEventSource.instances).toHaveLength(0)
  })
})

describe('useSSE — event delivery', () => {
  it('delivers received events in order', () => {
    const { result } = renderHook(() => useSSE({ baseUrl: 'http://localhost:3456' }))

    act(() => {
      MockEventSource.instances[0]?.simulateOpen()
      MockEventSource.instances[0]?.simulateEvent('session_started', { id: 'sess_1' }, '1')
      MockEventSource.instances[0]?.simulateEvent('session.updated', { id: 'sess_1' }, '2')
    })

    expect(result.current.events).toHaveLength(2)
    expect(result.current.events[0]?.type).toBe('session_started')
    expect(result.current.events[1]?.type).toBe('session.updated')
  })

  it('updates lastEventId from received events', () => {
    const { result } = renderHook(() => useSSE({ baseUrl: 'http://localhost:3456' }))

    act(() => {
      MockEventSource.instances[0]?.simulateOpen()
      MockEventSource.instances[0]?.simulateEvent('ping', {}, '42')
    })

    expect(result.current.lastEventId).toBe('42')
  })

  it('trims events list to maxEvents', () => {
    const { result } = renderHook(() => useSSE({ baseUrl: 'http://localhost:3456', maxEvents: 3 }))

    act(() => {
      MockEventSource.instances[0]?.simulateOpen()
      for (let i = 0; i < 5; i++) {
        MockEventSource.instances[0]?.simulateEvent('ping', { i }, String(i))
      }
    })

    expect(result.current.events).toHaveLength(3)
  })
})

describe('useSSE — reconnect backoff', () => {
  it('reconnects after error with exponential backoff (1s first retry)', async () => {
    renderHook(() => useSSE({ baseUrl: 'http://localhost:3456' }))

    act(() => {
      MockEventSource.instances[0]?.simulateError()
    })

    expect(MockEventSource.instances).toHaveLength(1) // not yet reconnected

    await act(async () => {
      vi.advanceTimersByTime(1000) // first backoff = 1s
    })

    expect(MockEventSource.instances).toHaveLength(2) // reconnected
  })

  it('closes EventSource on unmount (no leak)', () => {
    const { result, unmount } = renderHook(() => useSSE({ baseUrl: 'http://localhost:3456' }))
    const es = MockEventSource.instances[0]
    if (es == null) throw new Error('No EventSource')

    act(() => es.simulateOpen())
    expect(result.current.connected).toBe('connected')

    unmount()

    // After unmount, the EventSource should be closed
    expect(es.readyState).toBe(es.CLOSED)
  })
})

describe('useSSE — URL construction', () => {
  it('includes session filter in URL query string', () => {
    renderHook(() => useSSE({ baseUrl: 'http://localhost', filter: { session: 'sess_123' } }))
    expect(MockEventSource.instances[0]?.url).toContain('session=sess_123')
  })

  it('includes type filter in URL query string', () => {
    renderHook(() =>
      useSSE({ baseUrl: 'http://localhost', filter: { type: ['settings.changed', 'ping'] } }),
    )
    expect(MockEventSource.instances[0]?.url).toContain('type=')
  })
})
