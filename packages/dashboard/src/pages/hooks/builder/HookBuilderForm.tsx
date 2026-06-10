/**
 * HookBuilderForm — composes wizard steps + navigation (Sprint 56B T56B-4).
 * Sprint 61A: wires in ExtraFieldsEditor (T61A-5..11), McpToolEditor (T61A-3), HttpHeadersEditor (T61A-4/9).
 * Receives all state from useHookBuilderForm hook.
 */
import { useMemo } from 'react'
import { WIZARD_STEPS } from './buildHookConfig'
import { EventSelector } from './EventSelector'
import { MatcherInput } from './MatcherInput'
import { ExecutionTypeSelector } from './ExecutionTypeSelector'
import { ActionTypeSelector } from './ActionTypeSelector'
import { ScriptEditor } from './ScriptEditor'
import { PreviewStep } from './PreviewStep'
import { WizardNavigation } from './WizardNavigation'
import { ExtraFieldsEditor } from './ExtraFieldsEditor'
import { McpToolEditor } from './McpToolEditor'
import { HttpHeadersEditor } from './HttpHeadersEditor'
import type { useHookBuilderForm } from './useHookBuilderForm'

type HookBuilderFormProps = ReturnType<typeof useHookBuilderForm> & {
  editId: string | null
}

export function HookBuilderForm({
  event,
  matcher,
  execType,
  actionType,
  hookName,
  script,
  extra,
  stepIdx,
  savedScriptPath,
  saveError,
  matcherPreview,
  isSaving,
  isSaveSuccess,
  setEvent,
  setMatcher,
  setExecType,
  setActionType,
  setHookName,
  setScript,
  setExtra,
  setStepIdx,
  save,
  editId,
}: HookBuilderFormProps) {
  const currentStep = WIZARD_STEPS[stepIdx] ?? 'Event'
  const isLastStep = stepIdx === WIZARD_STEPS.length - 1

  const canNext = useMemo(() => {
    if (currentStep === 'Event') return event.length > 0
    if (currentStep === 'Matcher') return matcherPreview !== null
    if (currentStep === 'Script' && (execType === 'script' || execType === 'command'))
      return script.trim().length > 0
    return true
  }, [currentStep, event, matcherPreview, execType, script])

  return (
    <div
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        padding: '20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
      }}
    >
      {currentStep === 'Event' && <EventSelector event={event} onChange={setEvent} />}
      {currentStep === 'Matcher' && (
        <MatcherInput matcher={matcher} matcherPreview={matcherPreview} onChange={setMatcher} />
      )}
      {currentStep === 'Execution' && (
        <>
          <ExecutionTypeSelector execType={execType} onChange={setExecType} />

          {/* T61A-3: mcp_tool handler editor */}
          {execType === 'mcp_tool' && (
            <div
              style={{
                marginTop: '8px',
                padding: '14px',
                background: 'var(--bg-1)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--r-2)',
              }}
            >
              <div
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  color: 'var(--ink-2)',
                  textTransform: 'uppercase',
                  letterSpacing: '.06em',
                  marginBottom: '10px',
                }}
              >
                MCP Tool Config
              </div>
              <McpToolEditor extra={extra} onChange={setExtra} />
            </div>
          )}

          {/* T61A-4/T61A-9: http handler editor */}
          {execType === 'http' && (
            <div
              style={{
                marginTop: '8px',
                padding: '14px',
                background: 'var(--bg-1)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--r-2)',
              }}
            >
              <div
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  color: 'var(--ink-2)',
                  textTransform: 'uppercase',
                  letterSpacing: '.06em',
                  marginBottom: '10px',
                }}
              >
                HTTP Config
              </div>
              <HttpHeadersEditor extra={extra} onChange={setExtra} />
            </div>
          )}

          {/* T61A-5..11: extra fields for all types */}
          <div
            style={{
              marginTop: '8px',
              padding: '14px',
              background: 'var(--bg-1)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-2)',
            }}
          >
            <div
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--ink-2)',
                textTransform: 'uppercase',
                letterSpacing: '.06em',
                marginBottom: '10px',
              }}
            >
              Advanced Options
            </div>
            <ExtraFieldsEditor execType={execType} extra={extra} onChange={setExtra} />
          </div>
        </>
      )}
      {currentStep === 'Action' && (
        <ActionTypeSelector actionType={actionType} onChange={setActionType} />
      )}
      {currentStep === 'Script' && (
        <ScriptEditor
          script={script}
          execType={execType}
          event={event}
          matcher={matcher}
          onChange={setScript}
        />
      )}
      {currentStep === 'Preview' && (
        <PreviewStep
          event={event}
          matcher={matcher}
          execType={execType}
          actionType={actionType}
          hookName={hookName}
          savedScriptPath={savedScriptPath}
          isSaving={isSaving}
          isSuccess={isSaveSuccess}
          saveError={saveError}
          editId={editId}
          onHookNameChange={setHookName}
        />
      )}

      <WizardNavigation
        stepIdx={stepIdx}
        canNext={canNext}
        isLastStep={isLastStep}
        isSaving={isSaving}
        editId={editId}
        onBack={() => setStepIdx((i) => Math.max(0, i - 1))}
        onNext={() => setStepIdx((i) => Math.min(WIZARD_STEPS.length - 1, i + 1))}
        onSave={save}
        onStepClick={(i) => setStepIdx(() => i)}
      />
    </div>
  )
}
