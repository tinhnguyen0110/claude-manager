/**
 * useTimelineState — scrubber state + URL ?at= sync (Sprint 53A T53A-11).
 *
 * Manages: cursorMs, playing, speed.
 * URL sync: reads ?at=<ms> on mount; writes ?at=<ms> on explicit seeks (not during playback
 * to avoid hundreds of URL writes per animation frame).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

const SPEEDS = [1, 2, 4, 8] as const
export type Speed = (typeof SPEEDS)[number]
export { SPEEDS }

export interface TimelineState {
  cursorMs: number
  playing: boolean
  speed: Speed
  setCursorMs: (ms: number) => void
  /** Seek to an explicit position (updates URL) */
  seekMs: (ms: number) => void
  setPlaying: (playing: boolean) => void
  setSpeed: (speed: Speed) => void
}

export function useTimelineState(sessionId: string, durationMs: number): TimelineState {
  const [searchParams, setSearchParams] = useSearchParams()
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<Speed>(1)

  // Init cursor from ?at= URL param on mount (T53A-11)
  const initCursorMs = (): number => {
    const atStr = searchParams.get('at')
    if (atStr == null) return 0
    const parsed = parseInt(atStr, 10)
    if (isNaN(parsed) || parsed < 0) return 0
    return parsed
  }

  const [cursorMs, setCursorMs] = useState<number>(initCursorMs)

  // Reset when sessionId changes
  useEffect(() => {
    setCursorMs(0)
    setPlaying(false)
  }, [sessionId])

  // Replay tick
  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = now - last
      last = now
      setCursorMs((prev) => {
        const next = prev + dt * speed
        if (next >= durationMs) {
          setPlaying(false)
          return durationMs
        }
        return next
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, speed, durationMs])

  // Explicit seek: update cursor + write ?at= URL (T53A-11)
  const seekMs = useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.min(ms, durationMs))
      setCursorMs(clamped)
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.set('at', String(Math.round(clamped)))
          return next
        },
        { replace: true },
      )
    },
    [durationMs, setSearchParams],
  )

  return {
    cursorMs,
    playing,
    speed,
    setCursorMs,
    seekMs,
    setPlaying,
    setSpeed,
  }
}
