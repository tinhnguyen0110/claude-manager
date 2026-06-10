// SSE route — Sprint 4 / T23 (auth aligned to spec in Sprint 7 architect verify).
// `GET /sse` — long-lived `text/event-stream`. PUBLIC per openapi.yaml `security: []`
// (loopback-only in v1; auth hardening lands in Sprint 11/13 when token storage
// + EventSource fetch-stream auth is wired). Rate limit intentionally NOT applied
// (a long-lived stream would consume the entire bucket on connection).

import type { Hono } from 'hono'
import { and, asc, desc, eq, gt } from 'drizzle-orm'
import { events } from '../db/schema.js'
import type { CcmDb } from '../db/index.js'
import type { BroadcastEvent, Broadcaster } from '../sse/broadcaster.js'

const HEARTBEAT_MS = 15_000
const REPLAY_DEFAULT_LIMIT = 50
const REPLAY_MAX_LIMIT = 500

interface SseOpts {
  broadcaster: Broadcaster
  /** Override heartbeat interval (tests pass a small number to keep CI fast). */
  heartbeatMs?: number
}

export function mountSseRoutes(app: Hono, opts: SseOpts): void {
  const heartbeatMs = opts.heartbeatMs ?? HEARTBEAT_MS

  // No auth middleware — /sse is public per openapi.yaml `security: []`.
  // v1 is loopback-only single-user; auth hardening for SSE is Sprint 11/13.
  app.get('/sse', (c) => {
    const db = c.get('db')
    const sessionFilter = c.req.query('session')
    const typeRaw = c.req.query('type')
    const filterTypes = typeRaw
      ? new Set(
          typeRaw
            .split(',')
            .map((s) => s.trim())
            .filter((s) => s.length > 0),
        )
      : undefined
    const lastEventId = parseLastEventId(
      c.req.query('lastEventId') ?? c.req.header('last-event-id'),
    )

    const sub = opts.broadcaster.subscribe({
      ...(sessionFilter !== undefined ? { filterSession: sessionFilter } : {}),
      ...(filterTypes !== undefined ? { filterTypes } : {}),
    })

    const replay = loadReplay(db, { lastEventId, sessionFilter, filterTypes })

    const encoder = new TextEncoder()
    let heartbeat: ReturnType<typeof setInterval> | undefined
    let pump: Promise<void> | undefined

    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        const send = (chunk: string) => {
          try {
            controller.enqueue(encoder.encode(chunk))
          } catch {
            /* stream already closed */
          }
        }

        // Replay first, with id: lines so reconnecting clients can use
        // Last-Event-ID for cursor-based resume.
        for (const evt of replay) {
          send(formatEvent(evt.broadcast, evt.dbId))
        }

        heartbeat = setInterval(() => send(`: heartbeat\n\n`), heartbeatMs)

        // Drain live events from the broadcaster into the stream.
        pump = (async () => {
          try {
            for await (const event of sub.events) {
              send(formatEvent(event))
            }
          } catch {
            /* iterator closed via unsubscribe */
          } finally {
            try {
              controller.close()
            } catch {
              /* already closed */
            }
          }
        })()
      },
      cancel: () => {
        if (heartbeat) clearInterval(heartbeat)
        sub.unsubscribe()
        // Allow the pump to settle so it doesn't try to enqueue after cancel.
        void pump
      },
    })

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no', // disable nginx response buffering
      },
    })
  })
}

// ─── helpers ───────────────────────────────────────────────────────────────

function parseLastEventId(raw: string | undefined): number | undefined {
  if (!raw) return undefined
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

interface ReplayItem {
  dbId: number
  broadcast: BroadcastEvent
}

function loadReplay(
  db: CcmDb,
  q: {
    lastEventId: number | undefined
    sessionFilter: string | undefined
    filterTypes: ReadonlySet<string> | undefined
  },
): ReplayItem[] {
  // When a cursor is provided, replay every event after it (capped) in
  // ascending order. Without a cursor, fetch the most-recent N descending
  // and reverse — gives the fresh dashboard a chronological tail.
  const conds = []
  if (q.lastEventId !== undefined) conds.push(gt(events.id, q.lastEventId))
  if (q.sessionFilter !== undefined) conds.push(eq(events.sessionId, q.sessionFilter))
  const where = conds.length > 0 ? and(...conds) : undefined

  const rows =
    q.lastEventId !== undefined
      ? db.select().from(events).where(where).orderBy(asc(events.id)).limit(REPLAY_MAX_LIMIT).all()
      : db
          .select()
          .from(events)
          .where(where)
          .orderBy(desc(events.id))
          .limit(REPLAY_DEFAULT_LIMIT)
          .all()
          .reverse()

  const items: ReplayItem[] = []
  for (const row of rows) {
    if (q.filterTypes !== undefined && !q.filterTypes.has(row.eventType)) continue
    items.push({
      dbId: row.id,
      broadcast: {
        type: row.eventType,
        atMs: row.createdAt,
        ...(row.sessionId !== null ? { sessionId: row.sessionId } : {}),
        payload: row.payload,
      },
    })
  }
  return items
}

function formatEvent(event: BroadcastEvent, id?: number): string {
  const lines: string[] = []
  if (id !== undefined) lines.push(`id: ${id}`)
  lines.push(`event: ${event.type}`)
  lines.push(`data: ${JSON.stringify(event)}`)
  lines.push('') // terminator
  lines.push('')
  return lines.join('\n')
}
