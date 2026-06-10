/**
 * WizardProgress — step progress bar for ProviderWizard (Sprint 85 T85-FE-2 extraction).
 * Preserves: wizard-step-{n} data-testids.
 */

interface WizardProgressProps {
  steps: readonly string[]
  currentStep: number
  onStepClick: (i: number) => void
}

export function WizardProgress({ steps, currentStep, onStepClick }: WizardProgressProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '4px',
        padding: '12px 18px',
        borderBottom: '1px solid var(--border)',
      }}
    >
      {steps.map((s, i) => (
        <div
          key={s}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            flex: i < steps.length - 1 ? '1' : 'none',
          }}
        >
          <div
            data-testid={`wizard-step-${i + 1}`}
            onClick={() => {
              if (i < currentStep) onStepClick(i)
            }}
            style={{
              width: '20px',
              height: '20px',
              borderRadius: '50%',
              fontSize: '10px',
              fontWeight: 600,
              display: 'grid',
              placeItems: 'center',
              cursor: i < currentStep ? 'pointer' : 'default',
              background:
                i < currentStep ? 'var(--ok)' : i === currentStep ? 'var(--accent)' : 'var(--bg-4)',
              color: i <= currentStep ? '#1a0d07' : 'var(--ink-3)',
              flexShrink: 0,
            }}
          >
            {i < currentStep ? '✓' : i + 1}
          </div>
          <span
            style={{
              fontSize: '11px',
              color: i === currentStep ? 'var(--ink-0)' : 'var(--ink-3)',
              fontWeight: i === currentStep ? 600 : 400,
              whiteSpace: 'nowrap',
            }}
          >
            {s}
          </span>
          {i < steps.length - 1 && (
            <div
              style={{
                flex: 1,
                height: '1px',
                background: i < currentStep ? 'var(--ok)' : 'var(--border)',
              }}
            />
          )}
        </div>
      ))}
    </div>
  )
}
