/**
 * SessionCardSkeleton — loading placeholder matching ActiveSessionsCards layout.
 * aria-busy + sr-only message for accessibility.
 */
import type { CSSProperties } from 'react'

export interface SessionCardSkeletonProps {
  count?: number
  'data-testid'?: string
}

function Bone({ w, h, style }: { w?: string; h?: number; style?: CSSProperties }) {
  return (
    <span
      className="skeleton"
      style={{
        display: 'block',
        width: w ?? '100%',
        height: h ?? 12,
        borderRadius: 'var(--r-1)',
        ...style,
      }}
    />
  )
}

function SingleCardSkeleton() {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'auto 1fr auto',
        gap: '14px',
        padding: '12px 14px',
        alignItems: 'center',
      }}
    >
      {/* Icon slot */}
      <Bone w="36px" h={36} style={{ borderRadius: '6px', flexShrink: 0 }} />

      {/* Main content */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <Bone w="120px" h={13} />
          <Bone w="36px" h={13} style={{ borderRadius: '999px' }} />
        </div>
        <Bone w="180px" h={11} />
        <Bone w="220px" h={4} style={{ marginTop: '4px', borderRadius: '999px' }} />
        <Bone w="80px" h={10} />
      </div>

      {/* Right panel */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-end' }}>
        <Bone w="48px" h={18} />
        <Bone w="60px" h={11} />
        <Bone w="52px" h={24} style={{ borderRadius: 'var(--r-2)' }} />
      </div>
    </div>
  )
}

export function SessionCardSkeleton({
  count = 2,
  'data-testid': testId,
}: SessionCardSkeletonProps) {
  return (
    <div
      data-testid={testId}
      aria-busy="true"
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        overflow: 'hidden',
      }}
    >
      {/* sr-only loading announcement */}
      <span
        style={{
          position: 'absolute',
          width: '1px',
          height: '1px',
          padding: 0,
          margin: '-1px',
          overflow: 'hidden',
          clip: 'rect(0,0,0,0)',
          whiteSpace: 'nowrap',
          border: 0,
        }}
      >
        Loading active sessions…
      </span>

      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: '10px 14px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <Bone w="16px" h={12} />
        <Bone w="100px" h={12} />
      </div>

      {/* Cards */}
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} style={{ borderTop: i > 0 ? '1px solid var(--border-soft)' : 'none' }}>
          <SingleCardSkeleton />
        </div>
      ))}
    </div>
  )
}
