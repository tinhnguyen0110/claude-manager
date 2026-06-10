/**
 * KanbanSkeleton — 4 columns with skeleton cards, matching TaskKanban layout.
 */
import type { CSSProperties } from 'react'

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

function ColumnSkeleton({ cards }: { cards: number }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 4px 8px' }}>
        <Bone w="48px" h={10} />
        <Bone w="12px" h={10} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {Array.from({ length: cards }).map((_, i) => (
          <div
            key={i}
            style={{
              background: 'var(--bg-3)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
              padding: '8px 9px',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            <Bone h={12} />
            <Bone w="60px" h={10} />
          </div>
        ))}
      </div>
    </div>
  )
}

export interface KanbanSkeletonProps {
  'data-testid'?: string
}

export function KanbanSkeleton({ 'data-testid': testId }: KanbanSkeletonProps) {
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
        Loading tasks…
      </span>

      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '10px 14px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <Bone w="12px" h={12} />
        <Bone w="48px" h={12} />
      </div>

      {/* 4 columns */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '8px',
          padding: '10px',
        }}
      >
        <ColumnSkeleton cards={1} />
        <ColumnSkeleton cards={2} />
        <ColumnSkeleton cards={0} />
        <ColumnSkeleton cards={1} />
      </div>
    </div>
  )
}
