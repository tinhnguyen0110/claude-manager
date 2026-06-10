/**
 * useModelSettingsForm — form state, populate-from-settings, and save mutation (Sprint 61 T61-2).
 * Extracted from SettingsModel.tsx.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { client, CcmOfflineError, type SettingsScope } from '../../api/client'
import { qk } from '../../lib/queryClient'
import type { SaveBannerState } from '../settings-shared/SaveBanner'

export const PRESET_MODELS = [
  { value: 'claude-opus-4-7', label: 'Claude Opus 4.7' },
  { value: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6' },
  { value: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5' },
  { value: 'custom', label: 'Custom model ID…' },
]

export type EffortLevel = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export const EFFORT_LEVELS: EffortLevel[] = ['low', 'medium', 'high', 'xhigh', 'max']

export const ALIAS_KEYS = [
  { key: 'ANTHROPIC_MODEL', label: 'ANTHROPIC_MODEL', testId: 'anthropic-model-input' },
  {
    key: 'ANTHROPIC_DEFAULT_SONNET_MODEL',
    label: 'ANTHROPIC_DEFAULT_SONNET_MODEL',
    testId: 'sonnet-model-input',
  },
  {
    key: 'ANTHROPIC_DEFAULT_OPUS_MODEL',
    label: 'ANTHROPIC_DEFAULT_OPUS_MODEL',
    testId: 'opus-model-input',
  },
  {
    key: 'ANTHROPIC_DEFAULT_HAIKU_MODEL',
    label: 'ANTHROPIC_DEFAULT_HAIKU_MODEL',
    testId: 'haiku-model-input',
  },
] as const

export const BUILTIN_MODELS = [
  'claude-opus-4-7',
  'claude-sonnet-4-6',
  'claude-haiku-4-5-20251001',
  'claude-opus-4-5',
  'claude-sonnet-4-5',
]

export interface ModelSettingsFormState {
  selectedModel: string
  setSelectedModel: (v: string) => void
  customModelId: string
  setCustomModelId: (v: string) => void
  advisorModel: string
  setAdvisorModel: (v: string) => void
  aliases: Record<string, string>
  setAlias: (key: string, value: string) => void
  availableModels: string[]
  toggleAvailableModel: (m: string) => void
  modelOverridesRaw: string
  setModelOverridesRaw: (v: string) => void
  modelOverridesError: string | null
  setModelOverridesError: (v: string | null) => void
  effortLevel: EffortLevel
  setEffortLevel: (v: EffortLevel) => void
  alwaysThinkingEnabled: boolean
  setAlwaysThinkingEnabled: (fn: (v: boolean) => boolean) => void
  fastMode: boolean
  setFastMode: (fn: (v: boolean) => boolean) => void
  effectiveModel: string
  allAliasMatch: boolean
  allToModelEnabled: boolean
  handleAllToModel: () => void
  isModelOverridesValid: boolean
  unknownFields: Record<string, unknown>
  handleUnknownSave: (fields: Record<string, unknown>) => Promise<void>
  banner: SaveBannerState | null
  setBanner: (b: SaveBannerState | null) => void
  isLoading: boolean
  isOffline: boolean
  isSaving: boolean
  save: () => void
}

export function useModelSettingsForm(scope: SettingsScope): ModelSettingsFormState {
  const qc = useQueryClient()
  const [banner, setBanner] = useState<SaveBannerState | null>(null)

  const [selectedModel, setSelectedModel] = useState('claude-sonnet-4-6')
  const [customModelId, setCustomModelId] = useState('')
  const [advisorModel, setAdvisorModel] = useState('')
  const [aliases, setAliases] = useState<Record<string, string>>({
    ANTHROPIC_MODEL: '',
    ANTHROPIC_DEFAULT_SONNET_MODEL: '',
    ANTHROPIC_DEFAULT_OPUS_MODEL: '',
    ANTHROPIC_DEFAULT_HAIKU_MODEL: '',
  })
  const [availableModels, setAvailableModels] = useState<string[]>([])
  const [modelOverridesRaw, setModelOverridesRaw] = useState('{}')
  const [modelOverridesError, setModelOverridesError] = useState<string | null>(null)
  const [effortLevel, setEffortLevel] = useState<EffortLevel>('medium')
  const [alwaysThinkingEnabled, setAlwaysThinkingEnabled] = useState(false)
  const [fastMode, setFastMode] = useState(false)

  const { data, isLoading, error } = useQuery({
    queryKey: qk.settings.scope(scope),
    queryFn: async () => (await client.settings.get(scope)).data,
  })

  useEffect(() => {
    if (data == null) return
    const k = data.known
    const env = (k.env ?? {}) as Record<string, string>
    const m = k.model ?? 'claude-sonnet-4-6'
    const isPreset = PRESET_MODELS.some((p) => p.value !== 'custom' && p.value === m)
    setSelectedModel(isPreset ? m : 'custom')
    setCustomModelId(isPreset ? '' : m)
    setAdvisorModel(k.advisorModel ?? '')
    setAliases({
      ANTHROPIC_MODEL: env['ANTHROPIC_MODEL'] ?? '',
      ANTHROPIC_DEFAULT_SONNET_MODEL: env['ANTHROPIC_DEFAULT_SONNET_MODEL'] ?? '',
      ANTHROPIC_DEFAULT_OPUS_MODEL: env['ANTHROPIC_DEFAULT_OPUS_MODEL'] ?? '',
      ANTHROPIC_DEFAULT_HAIKU_MODEL: env['ANTHROPIC_DEFAULT_HAIKU_MODEL'] ?? '',
    })
    setAvailableModels(k.availableModels ?? [])
    setModelOverridesRaw(JSON.stringify(k.modelOverrides ?? {}, null, 2))
    setEffortLevel((k.effortLevel as EffortLevel | undefined) ?? 'medium')
    setAlwaysThinkingEnabled(k.alwaysThinkingEnabled ?? false)
    setFastMode(k.fastMode ?? false)
  }, [data])

  const setAlias = useCallback((key: string, value: string) => {
    setAliases((prev) => ({ ...prev, [key]: value }))
  }, [])

  const toggleAvailableModel = (m: string) => {
    setAvailableModels((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]))
  }

  const effectiveModel = selectedModel === 'custom' ? customModelId.trim() : selectedModel
  const aliasValues = Object.values(aliases).filter((v) => v.trim().length > 0)
  const allAliasMatch = aliasValues.length >= 3 && aliasValues.every((v) => v === aliasValues[0])
  const allToModelEnabled = effectiveModel.length > 0

  const handleAllToModel = () => {
    if (!allToModelEnabled) return
    setAliases({
      ANTHROPIC_MODEL: effectiveModel,
      ANTHROPIC_DEFAULT_SONNET_MODEL: effectiveModel,
      ANTHROPIC_DEFAULT_OPUS_MODEL: effectiveModel,
      ANTHROPIC_DEFAULT_HAIKU_MODEL: effectiveModel,
    })
  }

  const parseModelOverrides = (): Record<string, string> | null => {
    try {
      const parsed = JSON.parse(modelOverridesRaw)
      if (typeof parsed !== 'object' || Array.isArray(parsed)) return null
      return parsed as Record<string, string>
    } catch {
      return null
    }
  }

  const isModelOverridesValid = useMemo(() => parseModelOverrides() !== null, [modelOverridesRaw])

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!isModelOverridesValid) throw new Error('Fix modelOverrides JSON before saving.')
      const modelOverrides = parseModelOverrides() ?? {}
      const env: Record<string, string> = {}
      for (const [k, v] of Object.entries(aliases)) {
        if (v.trim()) env[k] = v.trim()
      }
      await client.settings.put(scope, {
        known: {
          ...(effectiveModel ? { model: effectiveModel } : {}),
          ...(advisorModel.trim() ? { advisorModel: advisorModel.trim() } : {}),
          ...(availableModels.length > 0 ? { availableModels } : {}),
          ...(Object.keys(modelOverrides).length > 0 ? { modelOverrides } : {}),
          effortLevel,
          alwaysThinkingEnabled,
          fastMode,
          ...(Object.keys(env).length > 0 ? { env } : {}),
        },
      })
    },
    onSuccess: () => {
      setBanner({ kind: 'success', message: 'Model configuration saved.' })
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

  const unknownFields = data?.unknownFields ?? {}
  const handleUnknownSave = async (fields: Record<string, unknown>) => {
    await client.settings.put(scope, { unknownFields: fields })
    void qc.invalidateQueries({ queryKey: qk.settings.scope(scope) })
  }

  return {
    selectedModel,
    setSelectedModel,
    customModelId,
    setCustomModelId,
    advisorModel,
    setAdvisorModel,
    aliases,
    setAlias,
    availableModels,
    toggleAvailableModel,
    modelOverridesRaw,
    setModelOverridesRaw,
    modelOverridesError,
    setModelOverridesError,
    effortLevel,
    setEffortLevel,
    alwaysThinkingEnabled,
    setAlwaysThinkingEnabled,
    fastMode,
    setFastMode,
    effectiveModel,
    allAliasMatch,
    allToModelEnabled,
    handleAllToModel,
    isModelOverridesValid,
    unknownFields,
    handleUnknownSave,
    banner,
    setBanner,
    isLoading,
    isOffline: error instanceof CcmOfflineError,
    isSaving: saveMutation.isPending,
    save: () => saveMutation.mutate(),
  }
}
