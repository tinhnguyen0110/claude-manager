/**
 * TimelinePicker — session list for /timeline route (Sprint 53A T53A-2 extraction).
 *
 * Sprint 52A reuse: uses SessionRow primitive from components/SessionRow.tsx.
 * Note: SessionRow renders data-testid="session-row-{id}" (not "timeline-pick-{id}").
 * Timeline.test.tsx updated accordingly — see test file.
 */
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { client, CcmOfflineError, type Session } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { SessionRow } from '../../components/SessionRow'
import type { SessionColumn } from '../../components/SessionRow'

// Columns relevant for timeline session picking (subset of all 11)
const PICKER_COLUMNS: SessionColumn[] = ['id', 'project', 'status', 'started', 'duration', 'chev']

export function TimelinePicker() {
  const navigate = useNavigate()
  const { data, error, isLoading } = useQuery({
    queryKey: qk.sessions.list({ limit: 30 }),
    queryFn: async () => (await client.sessions.list({ limit: 30 })).data,
  })
  const isOffline = error instanceof CcmOfflineError

  return (
    <div data-testid="screen-timeline" style={{ padding: '18px 22px' }}>
      <h1 style={{ fontSize: '15px', margin: 0 }}>Session Timeline</h1>
      <p style={{ margin: '4px 0 18px', color: 'var(--ink-2)', fontSize: '12px' }}>
        Pick a session to replay events with a scrubber and key-moment markers.
      </p>
      {isOffline ? (
        <div
          data-testid="timeline-picker-offline"
          style={{
            padding: '10px 14px',
            background: 'var(--err-soft)',
            border: '1px solid var(--err)',
            borderRadius: 'var(--r-2)',
            color: 'var(--err)',
            fontSize: '12px',
          }}
        >
          CCM server unreachable.
        </div>
      ) : isLoading || data == null ? (
        <div
          data-testid="timeline-picker-loading"
          style={{ color: 'var(--ink-3)', fontSize: '12px' }}
        >
          Loading sessions…
        </div>
      ) : data.items.length === 0 ? (
        <div
          data-testid="timeline-picker-empty"
          style={{ color: 'var(--ink-3)', fontSize: '12px' }}
        >
          No sessions yet — start a Claude Code session to populate the timeline.
        </div>
      ) : (
        <div
          data-testid="timeline-picker-list"
          style={{
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-3)',
            overflow: 'hidden',
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <tbody>
              {data.items.map((s: Session) => (
                <SessionRow
                  key={s.id}
                  session={s}
                  columns={PICKER_COLUMNS}
                  onClick={() => navigate(`/timeline/${encodeURIComponent(s.id)}`)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
