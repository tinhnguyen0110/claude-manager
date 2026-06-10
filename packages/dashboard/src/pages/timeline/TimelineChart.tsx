/**
 * TimelineChart — canvas cumulative-events chart (Sprint 53A T53A-2 extraction).
 * Extracted verbatim from Timeline.tsx. Behavior preserved exactly.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { TimelineEntry } from '../../api/client'
import { eventTypeOf, formatRelative, KIND_COLOR } from './timeline-format'

interface ChartProps {
  events: TimelineEntry[]
  /** Current scrubber position in ms (relative to session start) */
  cursorMs: number
  /** Session duration in ms (used for x-axis scale) */
  durationMs: number
  onSeekMs: (ms: number) => void
}

const CHART_HEIGHT = 140
const CHART_PAD_X = 16
const CHART_PAD_Y_TOP = 12
const CHART_PAD_Y_BOTTOM = 22

export function TimelineChart({ events, cursorMs, durationMs, onSeekMs }: ChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(800)

  // Track container width for responsive canvas
  useEffect(() => {
    if (containerRef.current == null) return
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry != null) setWidth(entry.contentRect.width)
    })
    ro.observe(containerRef.current)
    return () => ro.disconnect()
  }, [])

  // Build cumulative series: each event adds 1 to count
  const series = useMemo(() => {
    if (events.length === 0) return []
    const t0 = events[0]!.atMs
    return events.map((e, i) => ({
      relMs: e.atMs - t0,
      count: i + 1,
      kind: eventTypeOf(e),
    }))
  }, [events])

  const maxCount = series.length === 0 ? 1 : series[series.length - 1]!.count
  const safeDuration = Math.max(durationMs, 1)

  const innerW = Math.max(width - CHART_PAD_X * 2, 1)
  const innerH = CHART_HEIGHT - CHART_PAD_Y_TOP - CHART_PAD_Y_BOTTOM
  const xFromMs = (ms: number) => CHART_PAD_X + (ms / safeDuration) * innerW
  const yFromCount = (count: number) => CHART_PAD_Y_TOP + innerH - (count / maxCount) * innerH

  // Re-paint on data / size change
  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas == null) return
    const dpr = window.devicePixelRatio ?? 1
    canvas.width = width * dpr
    canvas.height = CHART_HEIGHT * dpr
    canvas.style.width = `${width}px`
    canvas.style.height = `${CHART_HEIGHT}px`
    const ctx = canvas.getContext('2d')
    if (ctx == null) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, CHART_HEIGHT)

    // Background gridlines (4 horizontal)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)'
    ctx.lineWidth = 1
    for (let i = 0; i <= 4; i++) {
      const y = CHART_PAD_Y_TOP + (innerH * i) / 4
      ctx.beginPath()
      ctx.moveTo(CHART_PAD_X, y)
      ctx.lineTo(CHART_PAD_X + innerW, y)
      ctx.stroke()
    }

    // Cumulative-event step line
    if (series.length > 0) {
      ctx.strokeStyle = 'rgba(217, 119, 87, 0.95)'
      ctx.fillStyle = 'rgba(217, 119, 87, 0.15)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      const first = series[0]!
      ctx.moveTo(xFromMs(first.relMs), yFromCount(0))
      for (const pt of series) {
        ctx.lineTo(xFromMs(pt.relMs), yFromCount(pt.count - 1))
        ctx.lineTo(xFromMs(pt.relMs), yFromCount(pt.count))
      }
      const last = series[series.length - 1]!
      ctx.lineTo(xFromMs(safeDuration), yFromCount(last.count))
      ctx.lineTo(xFromMs(safeDuration), yFromCount(0))
      ctx.lineTo(xFromMs(0), yFromCount(0))
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }

    // Key moment markers
    for (const pt of series) {
      const color = KIND_COLOR[pt.kind]
      if (color == null) continue
      const stroke =
        pt.kind === 'task_completed'
          ? 'rgba(76, 217, 120, 0.7)'
          : pt.kind === 'session_ended'
            ? 'rgba(120, 120, 130, 0.6)'
            : pt.kind === 'task_created'
              ? 'rgba(120, 168, 230, 0.5)'
              : 'rgba(255, 255, 255, 0.05)'
      if (stroke === 'rgba(255, 255, 255, 0.05)') continue
      ctx.strokeStyle = stroke
      ctx.lineWidth = 1
      ctx.beginPath()
      const x = xFromMs(pt.relMs)
      ctx.moveTo(x, CHART_PAD_Y_TOP)
      ctx.lineTo(x, CHART_PAD_Y_TOP + innerH)
      ctx.stroke()
    }

    // Cursor (scrubber playhead)
    if (cursorMs > 0 || series.length > 0) {
      ctx.strokeStyle = 'rgba(217, 119, 87, 1)'
      ctx.lineWidth = 2
      ctx.beginPath()
      const cx = xFromMs(Math.min(cursorMs, safeDuration))
      ctx.moveTo(cx, 0)
      ctx.lineTo(cx, CHART_HEIGHT)
      ctx.stroke()
    }

    // X-axis labels
    ctx.fillStyle = 'rgba(180, 180, 190, 0.65)'
    ctx.font = '10px var(--font-mono, ui-monospace, monospace)'
    ctx.textAlign = 'left'
    ctx.fillText(formatRelative(0), CHART_PAD_X, CHART_HEIGHT - 6)
    ctx.textAlign = 'center'
    ctx.fillText(formatRelative(safeDuration / 2), CHART_PAD_X + innerW / 2, CHART_HEIGHT - 6)
    ctx.textAlign = 'right'
    ctx.fillText(formatRelative(safeDuration), CHART_PAD_X + innerW, CHART_HEIGHT - 6)

    // Y-axis label
    ctx.textAlign = 'left'
    ctx.fillText(String(maxCount), 2, CHART_PAD_Y_TOP + 4)
  }, [series, width, cursorMs, safeDuration, innerW, innerH, maxCount])

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const ms = ((x - CHART_PAD_X) / innerW) * safeDuration
    onSeekMs(Math.max(0, Math.min(ms, safeDuration)))
  }

  return (
    <div ref={containerRef} data-testid="timeline-chart-container">
      <canvas
        ref={canvasRef}
        data-testid="timeline-chart-canvas"
        onClick={onClick}
        style={{ display: 'block', cursor: 'crosshair' }}
        role="img"
        aria-label={`Cumulative event count chart, ${maxCount} total events over ${formatRelative(safeDuration)}`}
      />
    </div>
  )
}
