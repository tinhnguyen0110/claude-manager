/**
 * WizardNavigation — step progress bar + Back/Next/Save buttons (Sprint 56B T56B-2 extraction).
 */
import { WIZARD_STEPS } from './buildHookConfig'

export interface WizardNavigationProps {
  stepIdx: number
  canNext: boolean
  isLastStep: boolean
  isSaving: boolean
  editId: string | null
  onBack: () => void
  onNext: () => void
  onSave: () => void
  onStepClick: (i: number) => void
}

export function WizardNavigation({
  stepIdx,
  canNext,
  isLastStep,
  isSaving,
  editId,
  onBack,
  onNext,
  onSave,
  onStepClick,
}: WizardNavigationProps) {
  return (
    <>
      {/* Step progress bar */}
      <div data-testid="wizard-steps" style={{ display: 'flex', gap: '4px', marginBottom: '18px' }}>
        {WIZARD_STEPS.map((step, i) => (
          <button
            key={step}
            data-testid={`wizard-step-${step.toLowerCase()}`}
            onClick={() => {
              if (i < stepIdx) onStepClick(i)
            }}
            disabled={i > stepIdx}
            style={{
              flex: 1,
              padding: '6px 0',
              fontSize: '11px',
              background:
                i === stepIdx ? 'var(--accent)' : i < stepIdx ? 'var(--ok-soft)' : 'var(--bg-2)',
              color: i === stepIdx ? '#1a0d07' : i < stepIdx ? 'var(--ok)' : 'var(--ink-3)',
              border: `1px solid ${i === stepIdx ? 'var(--accent-deep)' : i < stepIdx ? '#2a4a2c' : 'var(--border)'}`,
              borderRadius: 'var(--r-2)',
              cursor: i < stepIdx ? 'pointer' : i === stepIdx ? 'default' : 'not-allowed',
              fontWeight: i === stepIdx ? 600 : 400,
              transition: 'all 100ms',
            }}
          >
            {i < stepIdx ? '✓ ' : ''}
            {step}
          </button>
        ))}
      </div>

      {/* Back/Next/Save */}
      <div
        style={{
          display: 'flex',
          gap: '8px',
          justifyContent: 'space-between',
          borderTop: '1px solid var(--border)',
          paddingTop: '14px',
        }}
      >
        <button
          data-testid="wizard-back-btn"
          onClick={onBack}
          disabled={stepIdx === 0}
          style={{
            padding: '6px 16px',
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

        {isLastStep ? (
          <button
            data-testid="wizard-save-btn"
            onClick={onSave}
            disabled={isSaving}
            style={{
              padding: '6px 20px',
              fontSize: '12px',
              background: 'var(--accent)',
              color: '#1a0d07',
              border: '1px solid var(--accent-deep)',
              borderRadius: 'var(--r-2)',
              cursor: isSaving ? 'not-allowed' : 'pointer',
              fontWeight: 600,
            }}
          >
            {isSaving ? 'Saving…' : editId != null ? 'Update hook' : 'Save hook'}
          </button>
        ) : (
          <button
            data-testid="wizard-next-btn"
            onClick={onNext}
            disabled={!canNext}
            style={{
              padding: '6px 20px',
              fontSize: '12px',
              background: canNext ? 'var(--accent)' : 'var(--bg-3)',
              color: canNext ? '#1a0d07' : 'var(--ink-3)',
              border: `1px solid ${canNext ? 'var(--accent-deep)' : 'var(--border)'}`,
              borderRadius: 'var(--r-2)',
              cursor: canNext ? 'pointer' : 'not-allowed',
              fontWeight: 600,
            }}
          >
            Next →
          </button>
        )}
      </div>
    </>
  )
}
