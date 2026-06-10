/**
 * ModelOverridesSection — JSON model overrides editor (Sprint 61 T61-2 extraction).
 */

export interface ModelOverridesSectionProps {
  modelOverridesRaw: string
  setModelOverridesRaw: (v: string) => void
  modelOverridesError: string | null
  setModelOverridesError: (v: string | null) => void
}

export function ModelOverridesSection({
  modelOverridesRaw,
  setModelOverridesRaw,
  modelOverridesError,
  setModelOverridesError,
}: ModelOverridesSectionProps) {
  return (
    <div
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        padding: '16px',
        marginBottom: '14px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
      }}
    >
      <h2 style={{ margin: 0, fontSize: '13px', fontWeight: 600 }}>Model overrides (JSON)</h2>
      <p style={{ margin: 0, fontSize: '11.5px', color: 'var(--ink-3)' }}>
        Fine-grained model substitution map.
      </p>
      <textarea
        data-testid="model-overrides-editor"
        value={modelOverridesRaw}
        onChange={(e) => {
          setModelOverridesRaw(e.target.value)
          try {
            JSON.parse(e.target.value)
            setModelOverridesError(null)
          } catch {
            setModelOverridesError('Invalid JSON')
          }
        }}
        rows={5}
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '12px',
          background: 'var(--bg-1)',
          border: `1px solid ${modelOverridesError != null ? 'var(--err)' : 'var(--border-strong)'}`,
          borderRadius: 'var(--r-2)',
          padding: '8px 10px',
          color: 'var(--ink-0)',
          resize: 'vertical',
        }}
      />
      {modelOverridesError != null && (
        <span style={{ fontSize: '11px', color: 'var(--err)', fontFamily: 'var(--font-mono)' }}>
          {modelOverridesError} — fix before saving
        </span>
      )}
    </div>
  )
}
