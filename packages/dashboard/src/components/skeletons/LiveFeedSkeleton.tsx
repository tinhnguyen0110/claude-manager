/**
 * LiveFeedSkeleton — 3 fake event entries matching LiveFeed layout.
 */

function Bone({ w, h }: { w?: string; h?: number }) {
  return (
    <span
      className="skeleton"
      style={{ display: 'block', width: w ?? '100%', height: h ?? 12, borderRadius: 'var(--r-1)' }}
    />
  )
}

export interface LiveFeedSkeletonProps {
  'data-testid'?: string
}

export function LiveFeedSkeleton({ 'data-testid': testId }: LiveFeedSkeletonProps) {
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
        Loading events…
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
        <Bone w="120px" h={12} />
      </div>

      {/* 3 fake entries */}
      {[80, 60, 100].map((textW, i) => (
        <div
          key={i}
          style={{
            display: 'grid',
            gridTemplateColumns: 'auto auto 1fr auto',
            gap: '12px',
            padding: '8px 14px',
            borderTop: i > 0 ? '1px solid var(--border-soft)' : 'none',
            alignItems: 'center',
          }}
        >
          <Bone w="40px" h={10} />
          <Bone w="36px" h={18} />
          <Bone w={`${textW}%`} h={12} />
          <Bone w="12px" h={12} />
        </div>
      ))}
    </div>
  )
}
