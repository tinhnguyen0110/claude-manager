/**
 * useFeatureFlags — all state, data-fetching and mutation for SettingsFeatureFlags
 * (Sprint 74 T74-1 extraction). Behavior identical to the inline logic in Sprint 12-62.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { client, CcmOfflineError, type SettingsScope } from '../../api/client'
import type { components } from '@ccm/contracts/generated/api-types'
import type { SaveBannerState } from '../settings-shared/SaveBanner'
import { qk } from '../../lib/queryClient'
import { SECTIONS, EXPERIMENTAL_FLAGS, type FlagField } from './flag-config'
import { boolToEnv, getFieldValue, setFieldValue } from './flag-helpers'

type SettingsKnown = components['schemas']['SettingsKnown']

export function useFeatureFlags() {
  const qc = useQueryClient()
  const [scope, setScope] = useState<SettingsScope>('user')
  const [banner, setBanner] = useState<SaveBannerState | null>(null)
  const [searchQ, setSearchQ] = useState('')

  const [envState, setEnvState] = useState<Record<string, string>>({})
  const [knownState, setKnownState] = useState<Partial<SettingsKnown>>({})
  const [unknownState, setUnknownState] = useState<Record<string, unknown>>({})

  const [dangerPending, setDangerPending] = useState<{
    field: FlagField
    newValue: boolean
    priorValue: boolean
  } | null>(null)

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Clear debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current != null) {
        clearTimeout(debounceTimerRef.current)
        debounceTimerRef.current = null
      }
    }
  }, [])

  const { data, isLoading, error } = useQuery({
    queryKey: qk.settings.scope(scope),
    queryFn: async () => (await client.settings.get(scope)).data,
  })

  const saveMutation = useMutation({
    mutationFn: async (payload: {
      known: Partial<SettingsKnown> & { env?: Record<string, string> }
      unknownFields?: Record<string, unknown>
    }) => {
      await client.settings.put(scope, payload)
    },
    onSuccess: () => {
      setBanner({ kind: 'success', message: 'Feature flags saved.' })
      void qc.invalidateQueries({ queryKey: qk.settings.scope(scope) })
    },
    onError: (err) => {
      setBanner({
        kind: 'error',
        message:
          err instanceof CcmOfflineError
            ? 'CCM server unreachable.'
            : err instanceof Error
              ? err.message
              : 'Save failed.',
      })
    },
  })

  useEffect(() => {
    if (data == null) return
    const env = (data.known.env ?? {}) as Record<string, string>
    setEnvState(env)
    setKnownState({
      ...(data.known.prefersReducedMotion != null
        ? { prefersReducedMotion: data.known.prefersReducedMotion }
        : {}),
      ...(data.known.syntaxHighlightingDisabled != null
        ? { syntaxHighlightingDisabled: data.known.syntaxHighlightingDisabled }
        : {}),
      ...(data.known.terminalTitleFromRename != null
        ? { terminalTitleFromRename: data.known.terminalTitleFromRename }
        : {}),
      ...(data.known.spinnerTipsEnabled != null
        ? { spinnerTipsEnabled: data.known.spinnerTipsEnabled }
        : {}),
      ...(data.known.defaultShell != null ? { defaultShell: data.known.defaultShell } : {}),
      ...(data.known.includeGitInstructions != null
        ? { includeGitInstructions: data.known.includeGitInstructions }
        : {}),
      ...(data.known.respectGitignore != null
        ? { respectGitignore: data.known.respectGitignore }
        : {}),
      ...(data.known.autoUpdatesChannel != null
        ? { autoUpdatesChannel: data.known.autoUpdatesChannel }
        : {}),
      ...(data.known.minimumVersion != null ? { minimumVersion: data.known.minimumVersion } : {}),
      ...(data.known.disableAllHooks != null
        ? { disableAllHooks: data.known.disableAllHooks }
        : {}),
      ...(data.known.feedbackSurveyRate != null
        ? { feedbackSurveyRate: data.known.feedbackSurveyRate }
        : {}),
    })
    setUnknownState(data.unknownFields)
  }, [data])

  const buildPayload = useCallback(
    () => ({ known: { ...knownState, env: envState }, unknownFields: unknownState }),
    [envState, knownState, unknownState],
  )

  const scheduleSafeWrite = useCallback(() => {
    if (debounceTimerRef.current != null) clearTimeout(debounceTimerRef.current)
    debounceTimerRef.current = setTimeout(() => {
      saveMutation.mutate(buildPayload())
      debounceTimerRef.current = null
    }, 500)
  }, [buildPayload, saveMutation])

  const handleToggle = useCallback(
    (field: FlagField, newValue: boolean) => {
      if (field.dangerous) {
        const priorValue = getFieldValue(field, envState, knownState, unknownState) as boolean
        setDangerPending({ field, newValue, priorValue })
      } else {
        setFieldValue(field, newValue, setEnvState, setKnownState, setUnknownState)
        scheduleSafeWrite()
      }
    },
    [envState, knownState, unknownState, scheduleSafeWrite],
  )

  const handleChange = useCallback(
    (field: FlagField, value: string | number) => {
      setFieldValue(field, value, setEnvState, setKnownState, setUnknownState)
      scheduleSafeWrite()
    },
    [scheduleSafeWrite],
  )

  const handleDangerConfirm = () => {
    if (dangerPending == null) return
    const { field, newValue } = dangerPending
    setFieldValue(field, newValue, setEnvState, setKnownState, setUnknownState)
    const payload = { known: { ...knownState, env: envState }, unknownFields: unknownState }
    if (field.bucket === 'env') {
      payload.known.env = { ...envState, [field.key]: boolToEnv(newValue) }
    } else if (field.bucket === 'known') {
      payload.known = { ...knownState, env: envState, [field.key]: newValue }
    } else {
      payload.unknownFields = { ...unknownState, [field.key]: newValue }
    }
    saveMutation.mutate(payload)
    setDangerPending(null)
  }

  const handleDangerCancel = () => {
    setDangerPending(null)
  }

  const { enabledCount, experimentalEnabledCount } = useMemo(() => {
    const toggleFields = SECTIONS.flatMap((s) => s.fields).filter((f) => f.type === 'toggle')
    const enabled = toggleFields.filter((f) => {
      const v = getFieldValue(f, envState, knownState, unknownState)
      return v === true || v === '1'
    }).length
    const expEnabled = EXPERIMENTAL_FLAGS.filter((f) => {
      const v = getFieldValue(f, envState, knownState, unknownState)
      return v === true || v === '1'
    }).length
    return { enabledCount: enabled, experimentalEnabledCount: expEnabled }
  }, [envState, knownState, unknownState])

  const getNumberError = (field: FlagField): string | null => {
    if (field.type !== 'number' || field.range == null) return null
    const v = Number(getFieldValue(field, envState, knownState, unknownState))
    const [min, max] = field.range
    if (v < min || v > max) return `Must be ${min}–${max}`
    return null
  }

  const hasValidationErrors = SECTIONS.flatMap((s) => s.fields).some(
    (f) => getNumberError(f) != null,
  )

  const isOffline = error instanceof CcmOfflineError

  const unknownFieldsForEditor = Object.fromEntries(
    Object.entries(data?.unknownFields ?? {}).filter(
      ([k]) =>
        !SECTIONS.flatMap((s) => s.fields).some((f) => f.bucket === 'unknown' && f.key === k),
    ),
  )

  return {
    // Scope
    scope,
    setScope,
    // Banner
    banner,
    setBanner,
    // Search
    searchQ,
    setSearchQ,
    // Field state
    envState,
    setEnvState,
    knownState,
    setKnownState,
    unknownState,
    setUnknownState,
    // Danger modal
    dangerPending,
    handleDangerConfirm,
    handleDangerCancel,
    // Handlers
    handleToggle,
    handleChange,
    buildPayload,
    // Queries + mutations
    isLoading,
    isOffline,
    saveMutation,
    // Derived
    enabledCount,
    experimentalEnabledCount,
    getFieldValue: (f: FlagField) => getFieldValue(f, envState, knownState, unknownState),
    getNumberError,
    hasValidationErrors,
    unknownFieldsForEditor,
  }
}
