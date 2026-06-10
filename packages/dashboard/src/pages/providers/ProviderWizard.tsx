/**
 * ProviderWizard — 5-step modal for creating/editing provider profiles (Sprint 13B T13B-3).
 * Sprint 85 T85-FE-2: extracted step components to wizard/ subdir.
 *
 * SECURITY DISCIPLINE:
 * - auth_value uses MaskedField — NEVER posts mid-typing
 * - Only POSTs/PUTs on "Save" or "Save + Activate" button click
 * - Edit mode: authValue stays empty; server preserves existing encrypted value
 *
 * Steps: Provider Type → Connection → Model Mapping → Extra Env → Name & Scope
 * Live preview right rail: JsonPreview of env that will write on activate.
 *
 * Sub-modules: providers/wizard/
 *   WizardStepType.tsx         (step 1)
 *   WizardStepConnection.tsx   (step 2)
 *   WizardStepModels.tsx       (step 3)
 *   WizardStepEnv.tsx          (step 4)
 *   WizardStepNameScope.tsx    (step 5)
 */
import { useReducer, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { client, CcmOfflineError, type ProviderProfile } from '../../api/client'
import type { components } from '@ccm/contracts/generated/api-types'
type ProviderType = components['schemas']['ProviderType']
type AuthType = components['schemas']['AuthType']
import { qk } from '../../lib/queryClient'
import { SaveBanner, type SaveBannerState } from '../settings-shared/SaveBanner'
import { JsonPreview } from '../../components/JsonPreview'
import { DangerousToggleModal } from '../settings-shared/DangerousToggleModal'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import {
  buildEnvPreview,
  DEFAULT_MODEL_MAPPINGS,
  DEFAULT_AUTH_TYPE,
  EMPTY_WIZARD_STATE,
  type WizardState,
} from './buildEnvPreview'
import { WizardStepType } from './wizard/WizardStepType'
import { WizardStepConnection } from './wizard/WizardStepConnection'
import { WizardStepModels } from './wizard/WizardStepModels'
import { WizardStepEnv } from './wizard/WizardStepEnv'
import { WizardStepNameScope } from './wizard/WizardStepNameScope'
import { WizardProgress } from './wizard/WizardProgress'

// ─── Wizard reducer ───────────────────────────────────────────────────────────

type WizardAction =
  | { type: 'set-field'; key: keyof WizardState; value: unknown }
  | { type: 'set-mapping'; key: 'sonnet' | 'opus' | 'haiku'; value: string }
  | { type: 'set-extra-env'; env: Record<string, string> }
  | { type: 'set-provider-type'; providerType: ProviderType }
  | { type: 'load-from-profile'; profile: ProviderProfile }
  | { type: 'reset' }

function wizardReducer(state: WizardState, action: WizardAction): WizardState {
  switch (action.type) {
    case 'set-field':
      return { ...state, [action.key]: action.value }
    case 'set-mapping':
      return { ...state, modelMappings: { ...state.modelMappings, [action.key]: action.value } }
    case 'set-extra-env':
      return { ...state, extraEnv: action.env }
    case 'set-provider-type': {
      const pt = action.providerType
      return {
        ...state,
        providerType: pt,
        authType: DEFAULT_AUTH_TYPE[pt],
        modelMappings: { ...DEFAULT_MODEL_MAPPINGS[pt] },
        baseUrl: '',
        authValue: '',
        authHeaderName: 'Authorization',
        extraEnv: {},
      }
    }
    case 'load-from-profile': {
      const p = action.profile
      return {
        providerType: p.providerType,
        baseUrl: p.baseUrl ?? '',
        authType: p.authType,
        authValue: '', // never pre-fill — server keeps encrypted
        modelMappings: { ...p.modelMappings },
        extraEnv: { ...(p.extraEnv ?? {}) },
        authHeaderName: 'Authorization',
        name: p.name,
        scope: p.scope,
      }
    }
    case 'reset':
      return { ...EMPTY_WIZARD_STATE }
    default:
      return state
  }
}

// ─── Step definitions ─────────────────────────────────────────────────────────

const WIZARD_STEPS = [
  'Provider type',
  'Connection',
  'Model mapping',
  'Extra env',
  'Name & scope',
] as const

// ─── Main wizard ──────────────────────────────────────────────────────────────

export interface ProviderWizardProps {
  /** Null = create mode, non-null = edit mode */
  editProfile: ProviderProfile | null
  /** Initial state for import-pre-fill (T13B-4) */
  importState?: WizardState
  /** Jump to step (0-indexed) — used for import pre-fill (jumps to step 4) */
  initialStep?: number
  onClose: () => void
}

export function ProviderWizard({
  editProfile,
  importState,
  initialStep = 0,
  onClose,
}: ProviderWizardProps) {
  const qc = useQueryClient()
  const [stepIdx, setStepIdx] = useState(initialStep)
  const [banner, setBanner] = useState<SaveBannerState | null>(null)
  const [showCancelConfirm, setShowCancelConfirm] = useState(false)

  const initialState: WizardState =
    importState ??
    (editProfile != null
      ? wizardReducer(
          { ...EMPTY_WIZARD_STATE },
          { type: 'load-from-profile', profile: editProfile },
        )
      : { ...EMPTY_WIZARD_STATE })

  const [state, dispatch] = useReducer(wizardReducer, initialState)

  const isDirty = useMemo(
    () => JSON.stringify(state) !== JSON.stringify(initialState),
    [state, initialState],
  )

  const envPreview = useMemo(() => buildEnvPreview(state), [state])

  useEscapeKey(() => {
    if (isDirty) setShowCancelConfirm(true)
    else onClose()
  })

  const handleCancel = () => {
    if (isDirty) setShowCancelConfirm(true)
    else onClose()
  }

  const saveMutation = useMutation({
    mutationFn: async ({ activate }: { activate: boolean }) => {
      setBanner(null)
      const payload = {
        name: state.name.trim() || `${state.providerType}-profile`,
        providerType: state.providerType,
        authType: state.authType,
        ...(state.baseUrl.trim() ? { baseUrl: state.baseUrl.trim() } : {}),
        ...(state.authValue.trim() ? { authValue: state.authValue.trim() } : {}),
        modelMappings: state.modelMappings,
        ...(Object.keys(state.extraEnv).length > 0 ? { extraEnv: state.extraEnv } : {}),
        scope: state.scope,
      }
      let profile: ProviderProfile
      if (editProfile != null) {
        const res = await client.providers.update(editProfile.id, payload)
        profile = res.data
      } else {
        const res = await client.providers.create(payload)
        profile = res.data
      }
      if (activate) await client.providers.activate(profile.id)
      return { profile, activated: activate }
    },
    onSuccess: ({ activated }) => {
      void qc.invalidateQueries({ queryKey: qk.providers.list() })
      if (activated) {
        setBanner({
          kind: 'success',
          message: 'Profile saved and activated. Restart Claude Code to apply.',
        })
        setTimeout(onClose, 2000)
      } else {
        setBanner({ kind: 'success', message: 'Profile saved.' })
        setTimeout(onClose, 1000)
      }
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

  const canAdvance = stepIdx !== 0 || state.providerType.length > 0
  const isLastStep = stepIdx === WIZARD_STEPS.length - 1

  return (
    <>
      {/* Backdrop */}
      <div
        data-testid="wizard-modal"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'rgba(0,0,0,0.55)',
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) handleCancel()
        }}
      >
        {/* Modal */}
        <div
          style={{
            background: 'var(--bg-2)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-3)',
            width: 'min(92vw, 900px)',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: 'var(--sh-2)',
          }}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '14px 18px',
              borderBottom: '1px solid var(--border)',
            }}
          >
            <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>
              {editProfile != null ? `Edit: ${editProfile.name}` : 'New provider profile'}
            </h2>
            <button
              data-testid="wizard-cancel"
              onClick={handleCancel}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--ink-3)',
                cursor: 'pointer',
                fontSize: '18px',
                padding: '2px 6px',
              }}
              aria-label="Close wizard"
            >
              ✕
            </button>
          </div>

          {/* Step progress bar */}
          <WizardProgress steps={WIZARD_STEPS} currentStep={stepIdx} onStepClick={setStepIdx} />

          {/* Body — form + live preview */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 280px',
              flex: 1,
              overflow: 'hidden',
            }}
          >
            {/* Form area */}
            <div
              style={{
                padding: '18px',
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <SaveBanner state={banner} onDismiss={() => setBanner(null)} />

              {stepIdx === 0 && (
                <WizardStepType
                  value={state.providerType}
                  onSelect={(t) => dispatch({ type: 'set-provider-type', providerType: t })}
                />
              )}

              {stepIdx === 1 && (
                <WizardStepConnection
                  providerType={state.providerType}
                  authType={state.authType}
                  authValue={state.authValue}
                  baseUrl={state.baseUrl}
                  authHeaderName={state.authHeaderName}
                  editProfile={editProfile}
                  onAuthTypeChange={(t) =>
                    dispatch({ type: 'set-field', key: 'authType', value: t })
                  }
                  onAuthValueChange={(v) =>
                    dispatch({ type: 'set-field', key: 'authValue', value: v })
                  }
                  onBaseUrlChange={(v) => dispatch({ type: 'set-field', key: 'baseUrl', value: v })}
                  onAuthHeaderNameChange={(v) =>
                    dispatch({ type: 'set-field', key: 'authHeaderName', value: v })
                  }
                />
              )}

              {stepIdx === 2 && (
                <WizardStepModels
                  providerType={state.providerType}
                  modelMappings={state.modelMappings}
                  onMappingChange={(alias, value) =>
                    dispatch({ type: 'set-mapping', key: alias, value })
                  }
                />
              )}

              {stepIdx === 3 && (
                <WizardStepEnv
                  extraEnv={state.extraEnv}
                  onEnvChange={(env) => dispatch({ type: 'set-extra-env', env })}
                />
              )}

              {stepIdx === 4 && (
                <WizardStepNameScope
                  name={state.name}
                  scope={state.scope}
                  providerType={state.providerType}
                  onNameChange={(v) => dispatch({ type: 'set-field', key: 'name', value: v })}
                  onScopeChange={(s) => dispatch({ type: 'set-field', key: 'scope', value: s })}
                />
              )}

              {/* Navigation */}
              <div
                style={{
                  display: 'flex',
                  gap: '8px',
                  borderTop: '1px solid var(--border)',
                  paddingTop: '14px',
                  marginTop: 'auto',
                }}
              >
                <button
                  data-testid="wizard-back"
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                  disabled={stepIdx === 0}
                  style={{
                    padding: '6px 14px',
                    fontSize: '12px',
                    background: 'transparent',
                    color: stepIdx === 0 ? 'var(--ink-3)' : 'var(--ink-1)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 'var(--r-2)',
                    cursor: stepIdx === 0 ? 'not-allowed' : 'pointer',
                  }}
                >
                  ← Back
                </button>
                <div style={{ flex: 1 }} />
                {isLastStep ? (
                  <>
                    <button
                      data-testid="wizard-save"
                      onClick={() => saveMutation.mutate({ activate: false })}
                      disabled={saveMutation.isPending}
                      style={{
                        padding: '6px 14px',
                        fontSize: '12px',
                        background: 'var(--bg-3)',
                        color: 'var(--ink-1)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: 'var(--r-2)',
                        cursor: saveMutation.isPending ? 'not-allowed' : 'pointer',
                        fontWeight: 500,
                      }}
                    >
                      {saveMutation.isPending ? 'Saving…' : 'Save'}
                    </button>
                    <button
                      data-testid="wizard-save-activate"
                      onClick={() => saveMutation.mutate({ activate: true })}
                      disabled={saveMutation.isPending}
                      style={{
                        padding: '6px 16px',
                        fontSize: '12px',
                        background: 'var(--accent)',
                        color: '#1a0d07',
                        border: '1px solid var(--accent-deep)',
                        borderRadius: 'var(--r-2)',
                        cursor: saveMutation.isPending ? 'not-allowed' : 'pointer',
                        fontWeight: 600,
                      }}
                    >
                      Save + Activate
                    </button>
                  </>
                ) : (
                  <button
                    data-testid="wizard-next"
                    onClick={() => setStepIdx((i) => Math.min(WIZARD_STEPS.length - 1, i + 1))}
                    disabled={!canAdvance}
                    style={{
                      padding: '6px 16px',
                      fontSize: '12px',
                      background: canAdvance ? 'var(--accent)' : 'var(--bg-3)',
                      color: canAdvance ? '#1a0d07' : 'var(--ink-3)',
                      border: `1px solid ${canAdvance ? 'var(--accent-deep)' : 'var(--border)'}`,
                      borderRadius: 'var(--r-2)',
                      cursor: canAdvance ? 'pointer' : 'not-allowed',
                      fontWeight: 600,
                    }}
                  >
                    Next →
                  </button>
                )}
              </div>
            </div>

            {/* Live JSON preview right rail */}
            <div
              style={{
                borderLeft: '1px solid var(--border)',
                padding: '14px',
                overflowY: 'auto',
                background: 'var(--bg-1)',
              }}
            >
              <div
                style={{
                  fontSize: '11.5px',
                  fontWeight: 600,
                  color: 'var(--ink-2)',
                  marginBottom: '8px',
                  textTransform: 'uppercase',
                  letterSpacing: '.05em',
                }}
              >
                Live env preview
              </div>
              <JsonPreview value={envPreview} data-testid="live-env-preview" maxLines={30} />
              <div
                style={{
                  marginTop: '10px',
                  padding: '8px 10px',
                  background: 'var(--warn-soft)',
                  border: '1px solid #4a3a1f',
                  borderRadius: 'var(--r-2)',
                  fontSize: '11px',
                  color: 'var(--ink-1)',
                  lineHeight: 1.5,
                }}
              >
                <span>⚠ </span>
                Auth fields encrypted at rest — shown masked above
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Cancel-with-dirty confirm */}
      {showCancelConfirm && (
        <DangerousToggleModal
          label="Discard changes"
          fieldKey="wizard changes"
          description="You have unsaved changes in this wizard. Discarding will lose all entered values."
          enabling={false}
          onConfirm={() => {
            setShowCancelConfirm(false)
            onClose()
          }}
          onCancel={() => setShowCancelConfirm(false)}
        />
      )}
    </>
  )
}
