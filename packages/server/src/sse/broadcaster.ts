// In-memory SSE broadcaster — Sprint 4 / T23.
// Replaces NOOP_BROADCASTER from T20.
//
// Contract:
//   - `publish(event)` is non-blocking; events are queued per subscriber.
//   - Each subscriber has a per-instance buffer cap (default 1000). When the
//     cap is exceeded the oldest event is dropped and `droppedCount` is
//     incremented; on the next pull the subscriber receives a synthetic
//     `{type: 'dropped', payload: {droppedCount}}` event so the client can
//     resync via REST. This is lazy: drops accumulate until next read,
//     keeping the buffer constant-bounded under sustained load.
//   - Filtering happens at publish-time so a slow subscriber to one session
//     can't pressure other subscribers' buffers.

import type { SseBroadcaster } from '../app.js'

export interface BroadcastEvent {
  type: string
  atMs: number
  sessionId?: string
  payload?: unknown
}

export interface SubscribeOptions {
  /** Only deliver events whose `sessionId` matches this. */
  filterSession?: string
  /** Only deliver events whose `type` is in this set. */
  filterTypes?: ReadonlySet<string>
  /** Buffer cap before drop-oldest kicks in. Default 1000. */
  bufferCap?: number
}

export interface Subscription {
  id: string
  /**
   * Drains queued events. Yields until `unsubscribe()` is called or the
   * iterable is closed (at which point the for-await exits normally).
   */
  events: AsyncIterableIterator<BroadcastEvent>
  unsubscribe(): void
}

interface InternalSub {
  id: string
  filters: SubscribeOptions
  bufferCap: number
  queue: BroadcastEvent[]
  droppedCount: number
  closed: boolean
  /** Resolver used to wake the async iterator when a new event arrives. */
  resolveNext: (() => void) | undefined
}

export class Broadcaster implements SseBroadcaster {
  private readonly subs = new Map<string, InternalSub>()

  publish(event: BroadcastEvent): void {
    for (const sub of this.subs.values()) {
      if (!matchesFilter(event, sub.filters)) continue
      if (sub.queue.length >= sub.bufferCap) {
        sub.queue.shift() // drop oldest
        sub.droppedCount += 1
      }
      sub.queue.push(event)
      // Wake any pending iterator pull.
      sub.resolveNext?.()
      sub.resolveNext = undefined
    }
  }

  subscribe(opts: SubscribeOptions = {}): Subscription {
    const id = `sub_${crypto.randomUUID()}`
    const sub: InternalSub = {
      id,
      filters: opts,
      bufferCap: opts.bufferCap ?? 1000,
      queue: [],
      droppedCount: 0,
      closed: false,
      resolveNext: undefined,
    }
    this.subs.set(id, sub)

    const events = this.iterate(sub)
    return {
      id,
      events,
      unsubscribe: () => {
        sub.closed = true
        sub.resolveNext?.() // wake to let iterator exit
        this.subs.delete(id)
      },
    }
  }

  /** Number of active subscribers — used by tests + diagnostics. */
  get subscriberCount(): number {
    return this.subs.size
  }

  /** Tear down all subscribers (called on graceful shutdown). */
  closeAll(): void {
    for (const sub of this.subs.values()) {
      sub.closed = true
      sub.resolveNext?.()
    }
    this.subs.clear()
  }

  private async *iterate(sub: InternalSub): AsyncIterableIterator<BroadcastEvent> {
    // Loop drains pending queue + dropped counter even AFTER `closed` is
    // set, then exits cleanly. This guarantees that events published before
    // `unsubscribe()` are observable to the consumer.
    while (true) {
      if (sub.droppedCount > 0) {
        const droppedCount = sub.droppedCount
        sub.droppedCount = 0
        yield {
          type: 'dropped',
          atMs: Date.now(),
          payload: { droppedCount },
        }
        continue
      }
      const next = sub.queue.shift()
      if (next !== undefined) {
        yield next
        continue
      }
      if (sub.closed) return
      // No event available — park until publish() resolves us.
      await new Promise<void>((resolve) => {
        sub.resolveNext = resolve
      })
    }
  }
}

function matchesFilter(event: BroadcastEvent, filters: SubscribeOptions): boolean {
  if (filters.filterSession !== undefined && event.sessionId !== filters.filterSession) {
    return false
  }
  if (filters.filterTypes !== undefined && !filters.filterTypes.has(event.type)) {
    return false
  }
  return true
}
