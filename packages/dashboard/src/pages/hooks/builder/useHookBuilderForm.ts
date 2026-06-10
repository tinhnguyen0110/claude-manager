/**
 * useHookBuilderForm — form state, draft autosave, edit-load, save mutation (Sprint 56B T56B-3).
 * Extracted from HookBuilder.tsx. Owns all wizard state.
 * Sprint 61A: added extra fields (if, timeout, async, shell, statusMessage, headers, envVars, once).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import { client } from '../../../api/client'
import { qk } from '../../../lib/queryClient'
import {
  buildHookConfig,
  DEFAULT_EXTRA_FIELDS,
  DEFAULT_SCRIPT,
  DRAFT_KEY_PREFIX,
  type HookEvent,
  type ExecType,
  type ActionType,
  type HookExtraFields,
} from './buildHookConfig'

export interface HookBuilderForm {
  event: HookEvent
  matcher: string
  execType: ExecType
  actionType: ActionType
  hookName: string
  script: string
  extra: HookExtraFields
  isDirty: boolean
  stepIdx: number
  savedScriptPath: string | null
  saveError: string | null
  matcherPreview: string[] | null
  previewConfig: Record<string, unknown>
  isSaving: boolean
  isSaveSuccess: boolean
  setEvent: (e: HookEvent) => void
  setMatcher: (v: string) => void
  setExecType: (t: ExecType) => void
  setActionType: (a: ActionType) => void
  setHookName: (v: string) => void
  setScript: (v: string) => void
  setExtra: (partial: Partial<HookExtraFields>) => void
  setStepIdx: (fn: (i: number) => number) => void
  save: () => void
}

const MATCHER_TOOLS = ['Bash', 'Edit', 'Write', 'Read', 'Task', 'WebSearch']

/**
 * Map new UI ExecTypes to the API's existing enum.
 * The BE schema hasn't yet expanded to include command/http/mcp_tool.
 * Until BE updates, map to closest existing API type.
 */
function toApiExecType(t: ExecType): 'proxy' | 'script' | 'prompt' | 'agent' {
  switch (t) {
    case 'command':
    case 'script':
      return 'script'
    case 'http':
      return 'proxy'
    case 'mcp_tool':
      return 'agent'
    case 'prompt':
      return 'prompt'
    case 'agent':
      return 'agent'
  }
}

export function useHookBuilderForm(editId: string | null): HookBuilderForm {
  const navigate = useNavigate()
  const qc = useQueryClient()

  const [stepIdx, setStepIdx] = useState(0)
  const [event, setEventRaw] = useState<HookEvent>('PreToolUse')
  const [matcher, setMatcherRaw] = useState('.*')
  const [execType, setExecTypeRaw] = useState<ExecType>('command')
  const [actionType, setActionTypeRaw] = useState<ActionType>('observe')
  const [hookName, setHookNameRaw] = useState('')
  const [script, setScriptRaw] = useState(DEFAULT_SCRIPT)
  const [extra, setExtraRaw] = useState<HookExtraFields>({ ...DEFAULT_EXTRA_FIELDS })
  const [isDirty, setIsDirty] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedScriptPath, setSavedScriptPath] = useState<string | null>(null)

  const draftKey = `${DRAFT_KEY_PREFIX}-${editId ?? 'new'}`

  // Load existing hook for edit flow
  const { data: existingHooks } = useQuery({
    queryKey: qk.hooks.list(),
    queryFn: async () => (await client.hooks.list()).data,
    enabled: editId != null,
  })

  useEffect(() => {
    if (editId == null || existingHooks == null) return
    const def = existingHooks.definitions.find((d) => d.id === editId)
    if (def == null) return
    setHookNameRaw(def.name)
    setEventRaw((def.triggerEvent as HookEvent) || 'PreToolUse')
    setMatcherRaw(def.triggerMatcher ?? '.*')
    // Map API type back to UI ExecType (proxy → http as best guess; script → command)
    const rawExecType = def.executionType as string
    const uiExecType: ExecType =
      rawExecType === 'proxy'
        ? 'http'
        : rawExecType === 'script'
          ? 'command'
          : rawExecType === 'prompt'
            ? 'prompt'
            : rawExecType === 'agent'
              ? 'agent'
              : 'command'
    setExecTypeRaw(uiExecType)
    setActionTypeRaw((def.actionType as ActionType) || 'observe')
    if (def.payloadTemplate != null) setScriptRaw(def.payloadTemplate)
    // Note: extra fields from existing hooks are not persisted in current schema
    // They default to DEFAULT_EXTRA_FIELDS
  }, [editId, existingHooks])

  // Draft autosave
  useEffect(() => {
    if (!isDirty) return
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({ event, matcher, execType, actionType, hookName, script, extra }),
      )
    } catch {
      /* quota exceeded */
    }
  }, [event, matcher, execType, actionType, hookName, script, extra, isDirty, draftKey])

  // Load draft on mount (skip in edit mode)
  useEffect(() => {
    if (editId != null) return
    try {
      const raw = localStorage.getItem(draftKey)
      if (raw == null) return
      const draft = JSON.parse(raw) as Record<string, unknown>
      if (typeof draft.event === 'string') setEventRaw(draft.event as HookEvent)
      if (typeof draft.matcher === 'string') setMatcherRaw(draft.matcher)
      if (typeof draft.execType === 'string') setExecTypeRaw(draft.execType as ExecType)
      if (typeof draft.actionType === 'string') setActionTypeRaw(draft.actionType as ActionType)
      if (typeof draft.hookName === 'string') setHookNameRaw(draft.hookName)
      if (typeof draft.script === 'string') setScriptRaw(draft.script)
      if (draft.extra != null && typeof draft.extra === 'object') {
        setExtraRaw((prev) => ({ ...prev, ...(draft.extra as Partial<HookExtraFields>) }))
      }
    } catch {
      /* corrupt draft */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const markDirty = () => setIsDirty(true)

  const setEvent = useCallback((e: HookEvent) => {
    setEventRaw(e)
    markDirty()
  }, [])
  const setMatcher = useCallback((v: string) => {
    setMatcherRaw(v)
    markDirty()
  }, [])
  const setExecType = useCallback((t: ExecType) => {
    setExecTypeRaw(t)
    markDirty()
  }, [])
  const setActionType = useCallback((a: ActionType) => {
    setActionTypeRaw(a)
    markDirty()
  }, [])
  const setHookName = useCallback((v: string) => {
    setHookNameRaw(v)
    markDirty()
  }, [])
  const setScript = useCallback((v: string) => {
    setScriptRaw(v)
    markDirty()
  }, [])
  const setExtra = useCallback((partial: Partial<HookExtraFields>) => {
    setExtraRaw((prev) => ({ ...prev, ...partial }))
    markDirty()
  }, [])

  // Live JSON preview
  const previewConfig = useMemo(
    () => buildHookConfig(event, matcher, execType, actionType, hookName, extra),
    [event, matcher, execType, actionType, hookName, extra],
  )

  // Matcher live preview
  const matcherPreview = useMemo(() => {
    try {
      const re = new RegExp(matcher)
      return MATCHER_TOOLS.filter((t) => re.test(t))
    } catch {
      return null
    }
  }, [matcher])

  // Save mutation — 4 effects in one place
  const saveMutation = useMutation({
    mutationFn: async () => {
      setSaveError(null)
      const name = hookName.trim() || `${event.toLowerCase()}-hook`
      const apiExecType = toApiExecType(execType)
      if (editId != null) {
        const res = await client.hooks.update(editId, {
          kind: 'definition',
          name,
          triggerMatcher: matcher,
          executionType: apiExecType,
          actionType: actionType,
          ...(execType === 'script' || execType === 'command' ? { payloadTemplate: script } : {}),
        })
        const scriptPath = (res.data as Record<string, unknown>)['scriptPath']
        if (typeof scriptPath === 'string') setSavedScriptPath(scriptPath)
      } else {
        const res = await client.hooks.create({
          name,
          triggerEvent: event,
          triggerMatcher: matcher,
          executionType: apiExecType,
          actionType: actionType,
          ...(execType === 'script' || execType === 'command' ? { payloadTemplate: script } : {}),
        })
        const scriptPath = (res.data as Record<string, unknown>)['scriptPath']
        if (typeof scriptPath === 'string') setSavedScriptPath(scriptPath)
      }
      // Sync to settings.json (non-fatal)
      try {
        await client.hooks.sync({ scope: 'global', direction: 'db-to-file' })
      } catch {
        /* non-fatal */
      }
      // Clear draft
      try {
        localStorage.removeItem(draftKey)
      } catch {
        /* ignore */
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.hooks.list() })
      void qc.invalidateQueries({ queryKey: qk.hooks.drift() })
      void qc.invalidateQueries({ queryKey: qk.hooks.viewer() })
      setTimeout(() => void navigate('/hooks'), 2000)
    },
    onError: (err) => {
      setSaveError(err instanceof Error ? err.message : 'Save failed.')
    },
  })

  return {
    event,
    matcher,
    execType,
    actionType,
    hookName,
    script,
    extra,
    isDirty,
    stepIdx,
    savedScriptPath,
    saveError,
    matcherPreview,
    previewConfig,
    isSaving: saveMutation.isPending,
    isSaveSuccess: saveMutation.isSuccess,
    setEvent,
    setMatcher,
    setExecType,
    setActionType,
    setHookName,
    setScript,
    setExtra,
    setStepIdx,
    save: () => saveMutation.mutate(),
  }
}
