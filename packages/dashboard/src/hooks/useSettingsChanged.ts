/**
 * useSettingsChanged — convenience hook around useSSE filtered for settings.changed events.
 *
 * @example
 * const { lastChange, refetch, changeCount } = useSettingsChanged()
 * useEffect(() => { refetch() }, [lastChange, refetch])
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSSE, type SseRawEvent } from './useSSE'

export interface SettingsChangedEvent {
  scope: string
  at: number
}

export interface UseSettingsChangedResult {
  /** Most recent settings.changed event (null until first event). */
  lastChange: SettingsChangedEvent | null
  /** Call to trigger a re-fetch in the consumer. */
  refetch: () => void
  /** Incremented on each settings.changed event. */
  changeCount: number
}

export function useSettingsChanged(baseUrl?: string): UseSettingsChangedResult {
  const [lastChange, setLastChange] = useState<SettingsChangedEvent | null>(null)
  const [changeCount, setChangeCount] = useState(0)
  const processedLengthRef = useRef(0)

  const refetch = useCallback(() => {
    // Consumer re-renders by bumping a key; this is a signal to re-fetch
  }, [])

  const sseOpts: Parameters<typeof useSSE>[0] = {
    filter: { type: ['settings.changed'] },
    enabled: true,
    ...(baseUrl != null ? { baseUrl } : {}),
  }

  const { events } = useSSE(sseOpts)

  useEffect(() => {
    // Only process newly added events (avoid reprocessing on each render)
    const newEvents = events.slice(processedLengthRef.current)
    processedLengthRef.current = events.length

    const settingsEvents = newEvents.filter((e): e is SseRawEvent => e.type === 'settings.changed')

    if (settingsEvents.length === 0) return

    const latestEvent = settingsEvents[settingsEvents.length - 1]
    if (latestEvent == null) return

    const data = latestEvent.data as { scope?: string; at?: number } | null
    const change: SettingsChangedEvent = {
      scope: data?.scope ?? 'unknown',
      at: data?.at ?? latestEvent.receivedAt,
    }

    setLastChange(change)
    setChangeCount((n) => n + settingsEvents.length)
  }, [events])

  return { lastChange, refetch, changeCount }
}
