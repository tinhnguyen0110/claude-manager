/**
 * ProviderImportModal — Sprint 65 import-from-settings.json modal (Sprint 66 T66-2 extraction).
 * Detects provider type from env vars and creates a Provider profile.
 * Preserves: provider-import-modal, provider-import-none, provider-import-name,
 *            provider-import-confirm testids.
 */

export interface DetectedProvider {
  type: 'anthropic' | 'bedrock' | 'vertex' | 'foundry' | 'custom'
  envVars: Record<string, string>
  suggestedName: string
  note?: string
}

export interface ProviderImportModalProps {
  detected: DetectedProvider | 'none'
  importName: string
  isImporting: boolean
  onNameChange: (name: string) => void
  onConfirm: () => void
  onClose: () => void
}

export function ProviderImportModal({
  detected,
  importName,
  isImporting,
  onNameChange,
  onConfirm,
  onClose,
}: ProviderImportModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Import from settings.json"
      data-testid="provider-import-modal"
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
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        style={{
          background: 'var(--bg-2)',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--r-3)',
          width: 'min(92vw, 500px)',
          boxShadow: 'var(--sh-2)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>
            Import from settings.json
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--ink-3)',
              cursor: 'pointer',
              fontSize: '18px',
            }}
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div
          style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: '12px' }}
        >
          {detected === 'none' ? (
            <div
              data-testid="provider-import-none"
              style={{ color: 'var(--ink-2)', fontSize: '12.5px' }}
            >
              No provider configuration detected in settings.json env vars.
              <br />
              Set ANTHROPIC_API_KEY, CLAUDE_CODE_USE_BEDROCK, or similar env vars first.
            </div>
          ) : (
            <>
              <div style={{ fontSize: '12.5px', color: 'var(--ink-2)' }}>
                Detected provider:{' '}
                <strong style={{ color: 'var(--ink-0)' }}>{detected.type}</strong>
                {detected.note && (
                  <div style={{ fontSize: '11px', color: 'var(--warn)', marginTop: '4px' }}>
                    ⚠ {detected.note}
                  </div>
                )}
              </div>

              {Object.keys(detected.envVars).length > 0 && (
                <div>
                  <div
                    style={{
                      fontSize: '11px',
                      fontWeight: 600,
                      color: 'var(--ink-3)',
                      marginBottom: '4px',
                      textTransform: 'uppercase',
                      letterSpacing: '.05em',
                    }}
                  >
                    Detected env vars
                  </div>
                  <pre
                    style={{
                      margin: 0,
                      padding: '8px 10px',
                      background: 'var(--bg-1)',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--r-2)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '11px',
                      color: 'var(--ink-2)',
                    }}
                  >
                    {Object.entries(detected.envVars)
                      .map(([k]) => `${k}=***`)
                      .join('\n')}
                  </pre>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label
                  htmlFor="import-name"
                  style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--ink-2)' }}
                >
                  Profile name
                </label>
                <input
                  id="import-name"
                  data-testid="provider-import-name"
                  type="text"
                  value={importName}
                  onChange={(e) => onNameChange(e.target.value)}
                  style={{
                    padding: '7px 10px',
                    fontSize: '13px',
                    background: 'var(--bg-1)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 'var(--r-2)',
                    color: 'var(--ink-0)',
                    width: '100%',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </>
          )}

          {/* Actions */}
          <div
            style={{
              display: 'flex',
              gap: '8px',
              justifyContent: 'flex-end',
              paddingTop: '4px',
              borderTop: '1px solid var(--border)',
            }}
          >
            <button
              onClick={onClose}
              style={{
                padding: '6px 14px',
                fontSize: '12px',
                background: 'transparent',
                color: 'var(--ink-1)',
                border: '1px solid var(--border-strong)',
                borderRadius: 'var(--r-2)',
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            {detected !== 'none' && (
              <button
                data-testid="provider-import-confirm"
                onClick={onConfirm}
                disabled={isImporting || !importName.trim()}
                style={{
                  padding: '6px 18px',
                  fontSize: '12px',
                  background: 'var(--accent)',
                  color: '#1a0d07',
                  border: '1px solid var(--accent-deep)',
                  borderRadius: 'var(--r-2)',
                  cursor: isImporting ? 'not-allowed' : 'pointer',
                  fontWeight: 600,
                }}
              >
                {isImporting ? 'Importing…' : 'Import'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Detection helper (shared) ────────────────────────────────────────────────

export function detectProviderFromEnv(env: Record<string, string>): DetectedProvider | null {
  const has = (key: string) => Boolean(env[key])
  const get = (key: string) => env[key] ?? ''

  if (has('CLAUDE_CODE_USE_BEDROCK') && env['CLAUDE_CODE_USE_BEDROCK'] === '1') {
    return {
      type: 'bedrock',
      envVars: has('AWS_BEARER_TOKEN_BEDROCK')
        ? { AWS_BEARER_TOKEN_BEDROCK: get('AWS_BEARER_TOKEN_BEDROCK') }
        : {},
      suggestedName: 'Imported Bedrock',
    }
  }
  if (has('CLAUDE_CODE_USE_VERTEX') && env['CLAUDE_CODE_USE_VERTEX'] === '1') {
    return {
      type: 'vertex',
      envVars: has('ANTHROPIC_BASE_URL') ? { ANTHROPIC_BASE_URL: get('ANTHROPIC_BASE_URL') } : {},
      suggestedName: 'Imported Vertex',
    }
  }
  if (has('ANTHROPIC_BASE_URL') && !has('ANTHROPIC_API_KEY')) {
    return {
      type: 'custom',
      envVars: { ANTHROPIC_BASE_URL: get('ANTHROPIC_BASE_URL') },
      suggestedName: 'Imported Custom Endpoint',
      note: 'Base URL set without API key — may be a proxy or custom endpoint',
    }
  }
  if (has('ANTHROPIC_API_KEY')) {
    const ev: Record<string, string> = { ANTHROPIC_API_KEY: get('ANTHROPIC_API_KEY') }
    if (has('ANTHROPIC_BASE_URL')) ev['ANTHROPIC_BASE_URL'] = get('ANTHROPIC_BASE_URL')
    return {
      type: has('ANTHROPIC_BASE_URL') ? 'custom' : 'anthropic',
      envVars: ev,
      suggestedName: has('ANTHROPIC_BASE_URL') ? 'Imported Custom' : 'Imported Anthropic Direct',
    }
  }
  return null
}
