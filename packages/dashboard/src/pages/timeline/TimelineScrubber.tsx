/**
 * TimelineScrubber — playback controls + range input (Sprint 53A T53A-2 extraction).
 * Extracted from Timeline.tsx. Behavior preserved exactly.
 */
import { formatRelative, SPEEDS } from './timeline-format'
import type { Speed } from './useTimelineState'

interface ScrubberProps {
  cursorMs: number
  durationMs: number
  playing: boolean
  speed: Speed
  onSeek: (ms: number) => void
  onPlay: () => void
  onRestart: () => void
  onEnd: () => void
  onSpeedChange: (s: Speed) => void
}

function btnStyle(active = false): React.CSSProperties {
  return {
    width: 28,
    height: 28,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: active ? 'var(--accent-soft)' : 'var(--bg-3)',
    color: active ? 'var(--accent)' : 'var(--ink-1)',
    border: `1px solid ${active ? 'var(--accent-line)' : 'var(--border-strong)'}`,
    borderRadius: 'var(--r-2)',
    cursor: 'pointer',
    fontSize: '12px',
  }
}

export function TimelineScrubber({
  cursorMs,
  durationMs,
  playing,
  speed,
  onSeek,
  onPlay,
  onRestart,
  onEnd,
  onSpeedChange,
}: ScrubberProps) {
  return (
    <div
      data-testid="timeline-scrubber"
      style={{
        display: 'grid',
        gridTemplateColumns: 'auto auto auto 1fr auto',
        alignItems: 'center',
        gap: '10px',
        padding: '8px 12px',
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        marginBottom: '14px',
      }}
    >
      <button
        type="button"
        data-testid="scrubber-restart"
        aria-label="Jump to start"
        onClick={onRestart}
        style={btnStyle()}
      >
        ⏮
      </button>
      <button
        type="button"
        data-testid="scrubber-play"
        aria-label={playing ? 'Pause' : 'Play'}
        aria-pressed={playing}
        onClick={onPlay}
        style={btnStyle(playing)}
      >
        {playing ? '⏸' : '▶'}
      </button>
      <button
        type="button"
        data-testid="scrubber-end"
        aria-label="Jump to end"
        onClick={onEnd}
        style={btnStyle()}
      >
        ⏭
      </button>
      <input
        type="range"
        data-testid="scrubber-range"
        aria-label="Timeline scrubber"
        min={0}
        max={durationMs}
        step={Math.max(1, Math.floor(durationMs / 1000))}
        value={Math.min(cursorMs, durationMs)}
        onChange={(e) => onSeek(Number(e.target.value))}
        style={{ width: '100%', accentColor: 'var(--accent)' }}
      />
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          fontSize: '11px',
          color: 'var(--ink-3)',
          fontFamily: 'var(--font-mono)',
        }}
      >
        <span data-testid="scrubber-position">{formatRelative(cursorMs)}</span>
        <span aria-hidden>·</span>
        {SPEEDS.map((s: Speed) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={s === speed}
            data-testid={`scrubber-speed-${s}x`}
            onClick={() => onSpeedChange(s)}
            style={{
              padding: '2px 6px',
              fontSize: '10.5px',
              fontFamily: 'var(--font-mono)',
              background: s === speed ? 'var(--accent-soft)' : 'transparent',
              color: s === speed ? 'var(--accent)' : 'var(--ink-2)',
              border: `1px solid ${s === speed ? 'var(--accent-line)' : 'var(--border-strong)'}`,
              borderRadius: 'var(--r-1)',
              cursor: 'pointer',
            }}
          >
            {s}x
          </button>
        ))}
      </div>
    </div>
  )
}
