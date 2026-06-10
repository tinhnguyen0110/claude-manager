// Broadcaster unit tests — Sprint 4 / T23.

import { describe, expect, it } from 'vitest'
import { Broadcaster, type BroadcastEvent } from './broadcaster.js'

async function readN(
  iter: AsyncIterableIterator<BroadcastEvent>,
  n: number,
): Promise<BroadcastEvent[]> {
  const out: BroadcastEvent[] = []
  for (let i = 0; i < n; i++) {
    const next = await iter.next()
    if (next.done) break
    out.push(next.value)
  }
  return out
}

describe('Broadcaster — basic pub/sub', () => {
  it('subscribe → publish → receive (single subscriber)', async () => {
    const b = new Broadcaster()
    const sub = b.subscribe()
    const evt: BroadcastEvent = { type: 'tool_call', atMs: 1, sessionId: 's1' }
    b.publish(evt)
    const [received] = await readN(sub.events, 1)
    expect(received).toEqual(evt)
    sub.unsubscribe()
  })

  it('multiple subscribers each receive the same event', async () => {
    const b = new Broadcaster()
    const a = b.subscribe()
    const c = b.subscribe()
    const evt: BroadcastEvent = { type: 'session_started', atMs: 2, sessionId: 's' }
    b.publish(evt)
    const [aGot] = await readN(a.events, 1)
    const [cGot] = await readN(c.events, 1)
    expect(aGot).toEqual(evt)
    expect(cGot).toEqual(evt)
    a.unsubscribe()
    c.unsubscribe()
  })

  it('events arrive in publish order', async () => {
    const b = new Broadcaster()
    const sub = b.subscribe()
    for (let i = 0; i < 5; i++) {
      b.publish({ type: 'event', atMs: i, payload: { i } })
    }
    const got = await readN(sub.events, 5)
    expect(got.map((e) => (e.payload as { i: number }).i)).toEqual([0, 1, 2, 3, 4])
    sub.unsubscribe()
  })
})

describe('Broadcaster — filters', () => {
  it('filterSession only delivers matching events', async () => {
    const b = new Broadcaster()
    const sub = b.subscribe({ filterSession: 's1' })
    b.publish({ type: 'tool_call', atMs: 1, sessionId: 's1' })
    b.publish({ type: 'tool_call', atMs: 2, sessionId: 's2' }) // filtered out
    b.publish({ type: 'tool_call', atMs: 3, sessionId: 's1' })
    const got = await readN(sub.events, 2)
    expect(got.map((e) => e.atMs)).toEqual([1, 3])
    sub.unsubscribe()
  })

  it('filterTypes only delivers types in the set', async () => {
    const b = new Broadcaster()
    const sub = b.subscribe({ filterTypes: new Set(['tool_call', 'session_started']) })
    b.publish({ type: 'tool_call', atMs: 1 })
    b.publish({ type: 'task_changed', atMs: 2 }) // filtered
    b.publish({ type: 'session_started', atMs: 3 })
    const got = await readN(sub.events, 2)
    expect(got.map((e) => e.type)).toEqual(['tool_call', 'session_started'])
    sub.unsubscribe()
  })
})

describe('Broadcaster — backpressure', () => {
  it('drop-oldest + lazy dropped synthetic event when buffer overflows', async () => {
    const b = new Broadcaster()
    // Tiny buffer to force the overflow path.
    const sub = b.subscribe({ bufferCap: 3 })
    for (let i = 0; i < 6; i++) {
      b.publish({ type: 'event', atMs: i, payload: { i } })
    }
    // 3 most-recent events survive; 3 were dropped (i=0,1,2).
    const drained = await readN(sub.events, 4)
    // First yielded item should be the synthetic dropped event.
    expect(drained[0]?.type).toBe('dropped')
    expect((drained[0]?.payload as { droppedCount: number }).droppedCount).toBe(3)
    // Then the 3 retained real events i=3,4,5.
    expect(drained.slice(1).map((e) => (e.payload as { i: number }).i)).toEqual([3, 4, 5])
    sub.unsubscribe()
  })

  it('multiple drop-then-burst cycles each emit their own dropped event', async () => {
    const b = new Broadcaster()
    const sub = b.subscribe({ bufferCap: 2 })
    for (let i = 0; i < 4; i++) b.publish({ type: 'event', atMs: i }) // drops 2
    const first = await readN(sub.events, 3) // dropped + 2 retained
    expect(first[0]?.type).toBe('dropped')

    for (let i = 4; i < 7; i++) b.publish({ type: 'event', atMs: i }) // drops 1
    const second = await readN(sub.events, 3) // dropped + 2 retained
    expect(second[0]?.type).toBe('dropped')
    expect((second[0]?.payload as { droppedCount: number }).droppedCount).toBe(1)
    sub.unsubscribe()
  })
})

describe('Broadcaster — lifecycle', () => {
  it('unsubscribe stops delivery to that subscriber', async () => {
    const b = new Broadcaster()
    const sub = b.subscribe()
    b.publish({ type: 'a', atMs: 1 })
    sub.unsubscribe()
    expect(b.subscriberCount).toBe(0)
    b.publish({ type: 'b', atMs: 2 })
    // Drain the iterator to completion — it should yield only the pre-unsub event.
    const out: BroadcastEvent[] = []
    for await (const e of sub.events) out.push(e)
    expect(out.map((e) => e.type)).toEqual(['a'])
  })

  it('closeAll() unsubscribes every subscriber', () => {
    const b = new Broadcaster()
    b.subscribe()
    b.subscribe()
    b.subscribe()
    expect(b.subscriberCount).toBe(3)
    b.closeAll()
    expect(b.subscriberCount).toBe(0)
  })
})
