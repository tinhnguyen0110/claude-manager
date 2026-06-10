/**
 * PlanViewer — session plan detail page (Sprint 55 T55-2 extraction).
 * Extracted from Plans.tsx. Adds T55-5 skeleton + T55-6 empty state.
 */
import { useState } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { client, CcmOfflineError, type Plan } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { relTime } from './plan-format'
import { PlanCard } from './PlanCard'
import { PlanDiff } from './PlanDiff'

// ─── Loading skeleton ─────────────────────────────────────────────────────────

function PlanSkeleton() {
  return (
    <div
      data-testid="plan-skeleton"
      aria-busy="true"
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        overflow: 'hidden',
      }}
    >
      {/* Header skeleton */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: '10px 16px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <span
          className="skeleton"
          style={{ display: 'block', width: '48px', height: '20px', borderRadius: '999px' }}
        />
        <span
          className="skeleton"
          style={{ display: 'block', width: '120px', height: '16px', borderRadius: 'var(--r-1)' }}
        />
        <span
          className="skeleton"
          style={{
            display: 'block',
            width: '60px',
            height: '14px',
            borderRadius: 'var(--r-1)',
            marginLeft: 'auto',
          }}
        />
      </div>
      {/* Content skeleton */}
      <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <span
          className="skeleton"
          style={{ display: 'block', height: '18px', width: '60%', borderRadius: 'var(--r-1)' }}
        />
        <span
          className="skeleton"
          style={{ display: 'block', height: '13px', width: '90%', borderRadius: 'var(--r-1)' }}
        />
        <span
          className="skeleton"
          style={{ display: 'block', height: '13px', width: '80%', borderRadius: 'var(--r-1)' }}
        />
        <span
          className="skeleton"
          style={{ display: 'block', height: '13px', width: '70%', borderRadius: 'var(--r-1)' }}
        />
      </div>
    </div>
  )
}

// ─── PlanViewer ───────────────────────────────────────────────────────────────

export function PlanViewer() {
  const { id: sessionId } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const sid = sessionId ?? ''

  const { data, isLoading, error } = useQuery({
    queryKey: qk.sessions.plans(sid),
    queryFn: async () => {
      const res = await client.sessions.plans(sid)
      return res.data
    },
    enabled: sid.length > 0,
  })

  // T86-FE-1: fetch session to get projectPath for conversation deeplink
  const { data: sessionData } = useQuery({
    queryKey: qk.sessions.detail(sid),
    queryFn: async () => (await client.sessions.get(sid)).data,
    enabled: sid.length > 0,
    staleTime: 60_000,
  })

  const isOffline = error instanceof CcmOfflineError
  const is404 = error != null && !isOffline
  const plans: Plan[] = data ?? []

  // T61D-3: Diff state — which plan to diff (against its previous version)
  const [diffPlan, setDiffPlan] = useState<Plan | null>(null)
  const sortedPlans = [...plans].sort((a, b) => a.version - b.version) // ascending for prev lookup
  function getPrev(plan: Plan): Plan | null {
    const idx = sortedPlans.findIndex((p) => p.id === plan.id)
    return idx > 0 ? (sortedPlans[idx - 1] ?? null) : null
  }

  if (isLoading) {
    return (
      <div data-testid="screen-plan-viewer" style={{ padding: '18px 22px' }}>
        {/* T55-5: skeleton replaces "Loading…" text */}
        <PlanSkeleton />
      </div>
    )
  }

  if (is404 || isOffline) {
    return (
      <div
        data-testid="screen-plan-viewer"
        style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: '10px' }}
      >
        <div
          data-testid="plan-viewer-error"
          style={{
            padding: '10px 14px',
            background: 'var(--err-soft)',
            border: '1px solid var(--err)',
            borderRadius: 'var(--r-2)',
            fontSize: '12px',
            color: 'var(--err)',
          }}
        >
          {isOffline ? 'CCM server unreachable.' : 'Session not found.'}
        </div>
        <button
          onClick={() => void navigate('/plans')}
          style={{
            alignSelf: 'flex-start',
            padding: '5px 12px',
            fontSize: '12px',
            background: 'var(--bg-3)',
            color: 'var(--ink-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
          }}
        >
          ← Back to Plans
        </button>
      </div>
    )
  }

  return (
    <div data-testid="screen-plan-viewer" style={{ padding: '18px 22px 28px' }}>
      {/* Header */}
      <div
        style={{
          paddingBottom: '14px',
          marginBottom: '14px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '11px',
            color: 'var(--ink-3)',
            marginBottom: '4px',
          }}
        >
          <Link to="/plans" style={{ color: 'var(--ink-3)', textDecoration: 'underline' }}>
            plans
          </Link>
          {' / '}
          <span style={{ color: 'var(--ink-2)' }}>{sid.slice(0, 12)}</span>
        </div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>Plans · {sid.slice(0, 8)}</h1>
        {plans.length > 0 && (
          <p style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}>
            {plans.length} version{plans.length !== 1 ? 's' : ''}
            {(() => {
              const latest = [...plans].sort((a, b) => b.version - a.version)[0]
              if (!latest) return null
              return ` · last snapshot ${relTime(latest.createdAt)}`
            })()}
            {' · '}
            <Link
              to={`/sessions/${sid}`}
              style={{ color: 'var(--accent)', textDecoration: 'none' }}
            >
              Open session →
            </Link>
          </p>
        )}
      </div>

      {plans.length === 0 ? (
        // T55-6: empty state for session with no plans
        <div
          data-testid="plan-viewer-empty"
          style={{ padding: '32px', textAlign: 'center', color: 'var(--ink-3)', fontSize: '12px' }}
        >
          No plans for this session yet — Claude only writes plans when entering plan-mode
          (Shift+Tab)
        </div>
      ) : (
        <>
          {/* T61D-3: Diff modal */}
          {diffPlan != null && getPrev(diffPlan) != null && (
            <PlanDiff
              prevContent={getPrev(diffPlan)!.content}
              prevVersion={getPrev(diffPlan)!.version}
              currContent={diffPlan.content}
              currVersion={diffPlan.version}
              onClose={() => setDiffPlan(null)}
            />
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {/* Sprint 42 T42-4: render plans DESC (latest first) */}
            {[...plans]
              .sort((a, b) => b.version - a.version)
              .map((plan, idx) => {
                const hasPrev = getPrev(plan) != null
                return (
                  <div key={plan.id}>
                    {/* T61D-3: Diff button — shown above card when prev exists */}
                    {hasPrev && (
                      <div
                        style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '6px' }}
                      >
                        <button
                          data-testid="plan-diff-button"
                          onClick={() => setDiffPlan(plan)}
                          style={{
                            padding: '3px 10px',
                            fontSize: '11px',
                            background: 'var(--bg-3)',
                            color: 'var(--ink-2)',
                            border: '1px solid var(--border-strong)',
                            borderRadius: 'var(--r-2)',
                            cursor: 'pointer',
                          }}
                        >
                          ⇄ Diff vs prev
                        </button>
                      </div>
                    )}
                    <PlanCard
                      plan={plan}
                      isActive={idx === 0}
                      sessionId={sid}
                      {...(sessionData?.projectPath != null
                        ? { projectPath: sessionData.projectPath }
                        : {})}
                    />
                  </div>
                )
              })}
          </div>
        </>
      )}
    </div>
  )
}
