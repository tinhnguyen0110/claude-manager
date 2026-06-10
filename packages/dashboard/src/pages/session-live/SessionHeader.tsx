/**
 * SessionHeader — session metadata, duration clock, token counter, status.
 *
 * Sprint 40 T40-1/T40-2: layout matched to template s02-session-live.jsx.
 * Sprint 52B additions:
 *   T52B-3: Copy session ID button (clipboard + "Copied!" 2s feedback)
 *   T52B-4: Project name clickable → /sessions?search=<last-2-segments>
 *   T52B-5: Branch name clickable → /sessions?search=<branch>
 *   T52B-6: "Started Nh ago" relative time in meta row (updates every 60s)
 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Session } from '../../api/client'
import { formatProjectName, formatSessionActivity } from '../../lib/format'
import { Icon } from '../../Shell'
import { PulseDot } from '../../components/animations/PulseDot'

// ─── Elapsed helper ───────────────────────────────────────────────────────────

/** Sprint 40 T40-1: render elapsed inline (e.g. "24m" / "2h 14m") inside live pill. */
function formatElapsedShort(ms: number): string {
  const secs = Math.floor(ms / 1000)
  if (secs < 60) return `${secs}s`
  const mins = Math.floor(secs / 60)
  if (mins < 60) return `${mins}m`
  const hrs = Math.floor(mins / 60)
  const remMin = mins % 60
  return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`
}

function ElapsedLabel({ startedAt, isActive }: { startedAt: number; isActive: boolean }) {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!isActive) return
    const interval = setInterval(() => setTick((t) => t + 1), 30000) // refresh every 30s
    return () => clearInterval(interval)
  }, [isActive])
  return <>{formatElapsedShort(Date.now() - startedAt)}</>
}

// ─── T52B-6: "started/ended Nh ago" relative time ────────────────────────────

function formatAgoShort(ms: number): string {
  const elapsed = Date.now() - ms
  const secs = Math.floor(elapsed / 1000)
  if (secs < 60) return 'just now'
  const mins = Math.floor(secs / 60)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  return `${days}d ago`
}

function StartedAgo({ session }: { session: Session }) {
  const [, setTick] = useState(0)
  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), 60000) // refresh every 60s
    return () => clearInterval(interval)
  }, [])

  const isActive = session.status === 'active'
  const refMs = isActive ? session.startedAt : (session.endedAt ?? session.startedAt)
  const label = isActive ? 'started' : 'ended'

  return (
    <span
      data-testid="session-started-ago"
      style={{ color: 'var(--ink-3)', fontSize: '11.5px', fontFamily: 'var(--font-mono)' }}
    >
      {label} {formatAgoShort(refMs)}
    </span>
  )
}

// ─── T52B-3: Copy button ──────────────────────────────────────────────────────

function CopyButton({ value, testId }: { value: string; testId?: string }) {
  const [copied, setCopied] = useState(false)

  function handleCopy() {
    if (navigator.clipboard) {
      navigator.clipboard
        .writeText(value)
        .then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 2000)
        })
        .catch(() => {
          // fallback: execCommand
          fallbackCopy(value)
        })
    } else {
      fallbackCopy(value)
    }
  }

  function fallbackCopy(text: string) {
    try {
      const el = document.createElement('textarea')
      el.value = text
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // silently skip
    }
  }

  return (
    <button
      data-testid={testId}
      onClick={handleCopy}
      title={copied ? 'Copied!' : 'Copy session ID'}
      style={{
        background: 'none',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-1)',
        color: copied ? 'var(--ok)' : 'var(--ink-3)',
        cursor: 'pointer',
        padding: '1px 6px',
        fontSize: '10.5px',
        fontFamily: 'var(--font-mono)',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '3px',
        transition: 'color 0.15s, border-color 0.15s',
      }}
    >
      {copied ? '✓ Copied!' : '📋 Copy'}
    </button>
  )
}

// ─── T52B-4: Clickable project name ──────────────────────────────────────────

function ProjectLink({
  projectPath,
  navigate,
}: {
  projectPath: string | null | undefined
  navigate: ReturnType<typeof useNavigate>
}) {
  const displayName = formatProjectName(projectPath)
  // Best-effort: last 2 segments of path for search
  const parts = (projectPath ?? '').replace(/\/$/, '').split('/').filter(Boolean)
  const searchTerm = parts.slice(-2).join('/')

  return (
    <button
      data-testid="session-project-link"
      onClick={() => navigate(`/sessions?search=${encodeURIComponent(searchTerm)}`)}
      style={{
        background: 'none',
        border: 'none',
        color: 'var(--ink-2)',
        cursor: 'pointer',
        padding: 0,
        fontFamily: 'inherit',
        fontSize: 'inherit',
        textDecoration: 'underline',
        textDecorationColor: 'var(--border)',
      }}
      onMouseEnter={(e) => {
        ;(e.currentTarget as HTMLButtonElement).style.color = 'var(--accent)'
        ;(e.currentTarget as HTMLButtonElement).style.textDecorationColor = 'var(--accent)'
      }}
      onMouseLeave={(e) => {
        ;(e.currentTarget as HTMLButtonElement).style.color = 'var(--ink-2)'
        ;(e.currentTarget as HTMLButtonElement).style.textDecorationColor = 'var(--border)'
      }}
    >
      {displayName}
    </button>
  )
}

// ─── T52B-5: Clickable branch name ───────────────────────────────────────────

function BranchLink({
  branch,
  navigate,
}: {
  branch: string
  navigate: ReturnType<typeof useNavigate>
}) {
  return (
    <button
      data-testid="session-branch-link"
      onClick={() => navigate(`/sessions?search=${encodeURIComponent(branch)}`)}
      style={{
        background: 'none',
        border: 'none',
        color: 'var(--ink-2)',
        cursor: 'pointer',
        padding: 0,
        fontFamily: 'inherit',
        fontSize: 'inherit',
        textDecoration: 'underline',
        textDecorationColor: 'var(--border)',
      }}
      onMouseEnter={(e) => {
        ;(e.currentTarget as HTMLButtonElement).style.color = 'var(--accent)'
        ;(e.currentTarget as HTMLButtonElement).style.textDecorationColor = 'var(--accent)'
      }}
      onMouseLeave={(e) => {
        ;(e.currentTarget as HTMLButtonElement).style.color = 'var(--ink-2)'
        ;(e.currentTarget as HTMLButtonElement).style.textDecorationColor = 'var(--border)'
      }}
    >
      {branch}
    </button>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export interface SessionHeaderProps {
  session: Session
  liveTokens?: number
  'data-testid'?: string
}

export function SessionHeader({
  session,
  liveTokens: _liveTokens,
  'data-testid': testId,
}: SessionHeaderProps) {
  const navigate = useNavigate()
  const isActive = session.status === 'active'
  const projectName = formatProjectName(session.projectPath)

  return (
    <div
      data-testid={testId}
      style={{
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        paddingBottom: '14px',
        marginBottom: '16px',
        borderBottom: '1px solid var(--border)',
      }}
    >
      <div>
        {/* Breadcrumb */}
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '11px',
            color: 'var(--ink-3)',
            marginBottom: '4px',
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
          }}
        >
          <button
            onClick={() => navigate('/sessions')}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--ink-3)',
              cursor: 'pointer',
              padding: 0,
              fontFamily: 'inherit',
              fontSize: 'inherit',
            }}
          >
            sessions
          </button>
          {' / '}
          <span style={{ color: 'var(--ink-2)' }}>{session.id.slice(0, 10)}</span>
          {/* T52B-3: Copy button beside session ID */}
          <CopyButton value={session.id} testId="session-copy-link" />
          {' · '}
          {/* T52B-4: Clickable project name */}
          <ProjectLink projectPath={session.projectPath} navigate={navigate} />
        </div>

        {/* Title row */}
        <h1
          data-testid={testId != null ? `${testId}-title` : 'session-title'}
          style={{
            fontSize: '18px',
            fontWeight: 600,
            margin: '0 0 4px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            letterSpacing: '-.01em',
          }}
          tabIndex={-1}
        >
          {projectName}
          {' · '}
          {/* Inline status+elapsed pill */}
          <span
            data-testid={testId != null ? `${testId}-status-pill` : 'session-status-pill'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '2px 8px',
              borderRadius: '999px',
              fontSize: '11px',
              fontFamily: 'var(--font-mono)',
              fontWeight: 500,
              background: isActive ? 'var(--ok-soft)' : 'var(--bg-3)',
              border: isActive ? '1px solid #2a4a2c' : '1px solid var(--border)',
              color: isActive ? 'var(--ok)' : 'var(--ink-3)',
            }}
          >
            <PulseDot
              status={isActive ? 'live' : 'offline'}
              data-testid={testId != null ? `${testId}-pulse` : 'session-pulse'}
            />
            {/* T90D-FE-1: unified activity label via formatSessionActivity */}
            {formatSessionActivity(
              session.status,
              (session as { lastEventAt?: number | null }).lastEventAt,
              session.endedAt,
              session.tokenInputTotal,
              session.tokenOutputTotal,
            )}
          </span>
          {/* Provider+model accent pill */}
          {session.modelProvider && (
            <span
              data-testid={testId != null ? `${testId}-provider-pill` : 'session-provider-pill'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '2px 8px',
                borderRadius: '999px',
                fontSize: '11px',
                fontFamily: 'var(--font-mono)',
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-line)',
                color: 'var(--accent)',
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: 'var(--accent)',
                  display: 'inline-block',
                }}
              />
              {session.modelProvider}
            </span>
          )}
        </h1>

        {/* Meta row — branch · agent · model · started Nh ago */}
        <p
          style={{
            margin: 0,
            color: 'var(--ink-2)',
            fontSize: '12.5px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontFamily: 'var(--font-mono)',
          }}
        >
          {/* T52B-5: Clickable branch */}
          {session.gitBranch && <BranchLink branch={session.gitBranch} navigate={navigate} />}
          {session.gitBranch && session.agentRole && (
            <span style={{ color: 'var(--ink-4)' }}>·</span>
          )}
          {session.agentRole && (
            <span data-testid={testId != null ? `${testId}-role` : 'session-role'}>
              agent <span style={{ color: 'var(--accent)' }}>{session.agentRole}</span>
            </span>
          )}
          {session.modelProvider && (
            <>
              <span style={{ color: 'var(--ink-4)' }}>·</span>
              <span style={{ color: 'var(--ink-3)' }}>model {session.modelProvider}</span>
            </>
          )}
          {/* T52B-6: "started/ended Nh ago" */}
          <span style={{ color: 'var(--ink-4)' }}>·</span>
          <StartedAgo session={session} />
        </p>
      </div>

      {/* Actions */}
      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          style={{
            padding: '5px 11px',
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
          <Icon name="eye" size={12} /> Follow
        </button>
        <button
          style={{
            padding: '5px 11px',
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
          <Icon name="download" size={12} /> Export
        </button>
        {isActive && (
          <button
            style={{
              padding: '5px 11px',
              fontSize: '12px',
              background: 'var(--err-soft)',
              color: 'var(--err)',
              border: '1px solid #50272b',
              borderRadius: 'var(--r-2)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Icon name="x" size={12} /> Interrupt
          </button>
        )}
      </div>
    </div>
  )
}
