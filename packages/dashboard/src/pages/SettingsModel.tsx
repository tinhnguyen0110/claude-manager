/**
 * SettingsModel — Screen 10b: Model Configuration (Sprint 11 T11-2).
 * Sprint 61 T61-3: refactored from 737 LOC to thin orchestrator.
 *
 * Route: /settings/model (lazy-loaded)
 * Sub-components: pages/settings-model/
 *   useModelSettingsForm.ts, DefaultModelSection.tsx, ModelAliasesSection.tsx,
 *   ThinkingEffortSection.tsx, AvailableModelsSection.tsx, ModelOverridesSection.tsx
 *
 * Sprint 61 features:
 *   T61-4: Loading skeleton during fetch
 *   T61-5: Empty state if no settings configured
 *   T61-6: Copy current model name button
 */
import { useState } from 'react'
import { client, type SettingsScope } from '../api/client'
import { ScopeToggle, type Scope as ScopeToggleScope } from '../components/ScopeToggle'
import { UnknownFieldsEditor } from '../components/UnknownFieldsEditor'
import { SaveBanner } from './settings-shared/SaveBanner'
import { useModelSettingsForm } from './settings-model/useModelSettingsForm'
import { DefaultModelSection } from './settings-model/DefaultModelSection'
import { ModelAliasesSection } from './settings-model/ModelAliasesSection'
import { ThinkingEffortSection } from './settings-model/ThinkingEffortSection'
import { AvailableModelsSection } from './settings-model/AvailableModelsSection'
import { ModelOverridesSection } from './settings-model/ModelOverridesSection'

function toScopeToggle(s: SettingsScope): ScopeToggleScope {
  return s as ScopeToggleScope
}
function fromScopeToggle(s: ScopeToggleScope): SettingsScope {
  return s as SettingsScope
}

// ─── T61-4: Loading skeleton ──────────────────────────────────────────────────

function ModelSkeleton() {
  return (
    <div
      data-testid="model-skeleton"
      aria-busy="true"
      style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' }}
    >
      {[1, 2, 3].map((i) => (
        <div
          key={i}
          style={{
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-3)',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <span
            className="skeleton"
            style={{ display: 'block', height: 14, width: '30%', borderRadius: 'var(--r-1)' }}
          />
          <span
            className="skeleton"
            style={{ display: 'block', height: 32, width: '100%', borderRadius: 'var(--r-2)' }}
          />
        </div>
      ))}
    </div>
  )
}

// ─── T61-6: Copy current model button ────────────────────────────────────────

function CopyModelButton({ model }: { model: string }) {
  const [copied, setCopied] = useState(false)
  if (!model) return null
  function handleCopy() {
    const feedback = () => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(model).then(feedback).catch(feedback)
    } else {
      feedback()
    }
  }
  return (
    <button
      data-testid="copy-model-name"
      onClick={handleCopy}
      title={copied ? 'Copied!' : `Copy: ${model}`}
      style={{
        padding: '3px 8px',
        fontSize: '11px',
        background: copied ? 'var(--ok-soft)' : 'var(--bg-3)',
        color: copied ? 'var(--ok)' : 'var(--ink-2)',
        border: `1px solid ${copied ? '#2a4a2c' : 'var(--border-strong)'}`,
        borderRadius: 'var(--r-2)',
        cursor: 'pointer',
        fontFamily: 'var(--font-mono)',
      }}
    >
      {copied ? '✓ Copied!' : `⎘ ${model}`}
    </button>
  )
}

// ─── SettingsModel ────────────────────────────────────────────────────────────

export function SettingsModel() {
  const [scope, setScope] = useState<SettingsScope>('user')
  const form = useModelSettingsForm(scope)

  return (
    <div data-testid="screen-model-config" style={{ padding: '18px 22px 28px' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          paddingBottom: '14px',
          marginBottom: '14px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div>
          <div
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              color: 'var(--ink-3)',
              marginBottom: '4px',
            }}
          >
            claude settings / <span style={{ color: 'var(--ink-2)' }}>model config</span>
          </div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0, letterSpacing: '-.01em' }}>
            Model Configuration
          </h1>
          <p style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}>
            Set default model, aliases, and thinking preferences.
          </p>
        </div>

        {/* Active provider badge + T61-6 copy + Save */}
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <CopyModelButton model={form.effectiveModel} />
          <span
            data-testid="active-provider-badge"
            title="Provider Profiles — Sprint 13"
            style={{
              padding: '3px 10px',
              fontSize: '11px',
              background: 'var(--bg-3)',
              border: '1px solid var(--border-strong)',
              borderRadius: '999px',
              color: 'var(--ink-3)',
              cursor: 'help',
            }}
          >
            Provider: Anthropic Direct ↗
          </span>
          <button
            data-testid="save-model-config"
            onClick={form.save}
            disabled={
              form.isSaving || !form.isModelOverridesValid || form.isOffline || form.isLoading
            }
            style={{
              padding: '6px 18px',
              fontSize: '13px',
              background: 'var(--accent)',
              color: '#1a0d07',
              border: '1px solid var(--accent-deep)',
              borderRadius: 'var(--r-2)',
              cursor: form.isSaving ? 'not-allowed' : 'pointer',
              fontWeight: 600,
            }}
          >
            {form.isSaving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      {/* Scope toggle */}
      <div style={{ marginBottom: '16px' }}>
        <ScopeToggle
          value={toScopeToggle(scope)}
          onChange={(s) => {
            setScope(fromScopeToggle(s))
            form.setBanner(null)
          }}
          data-testid="scope-toggle"
        />
      </div>

      {/* Offline */}
      {form.isOffline && (
        <div
          style={{
            padding: '10px 14px',
            background: 'var(--err-soft)',
            border: '1px solid var(--err)',
            borderRadius: 'var(--r-2)',
            fontSize: '12px',
            color: 'var(--err)',
            marginBottom: '12px',
          }}
        >
          CCM server unreachable.
        </div>
      )}

      <SaveBanner
        state={form.banner}
        onDismiss={() => form.setBanner(null)}
        data-testid="model-banner"
      />

      {/* T61-4: skeleton shown while loading (sections still rendered below for test stability) */}
      {form.isLoading && !form.isOffline && <ModelSkeleton />}

      {/* T61-5: empty state when loaded but no meaningful config */}
      {!form.isLoading && !form.isOffline && form.effectiveModel === '' && (
        <div
          data-testid="model-empty-state"
          style={{
            padding: '32px',
            textAlign: 'center',
            color: 'var(--ink-3)',
            fontSize: '12px',
            marginBottom: '14px',
          }}
        >
          No model configured yet. Select a default model above and click Save to get started.
        </div>
      )}

      {/* Section components — always rendered so form is interactive immediately */}
      {!form.isOffline && (
        <>
          <DefaultModelSection
            selectedModel={form.selectedModel}
            setSelectedModel={form.setSelectedModel}
            customModelId={form.customModelId}
            setCustomModelId={form.setCustomModelId}
            advisorModel={form.advisorModel}
            setAdvisorModel={form.setAdvisorModel}
          />
          <ModelAliasesSection
            aliases={form.aliases}
            setAlias={form.setAlias}
            effectiveModel={form.effectiveModel}
            allToModelEnabled={form.allToModelEnabled}
            handleAllToModel={form.handleAllToModel}
          />
          <ThinkingEffortSection
            effortLevel={form.effortLevel}
            setEffortLevel={form.setEffortLevel}
            alwaysThinkingEnabled={form.alwaysThinkingEnabled}
            setAlwaysThinkingEnabled={form.setAlwaysThinkingEnabled}
            fastMode={form.fastMode}
            setFastMode={form.setFastMode}
          />
          <AvailableModelsSection
            availableModels={form.availableModels}
            toggleAvailableModel={form.toggleAvailableModel}
          />
          <ModelOverridesSection
            modelOverridesRaw={form.modelOverridesRaw}
            setModelOverridesRaw={form.setModelOverridesRaw}
            modelOverridesError={form.modelOverridesError}
            setModelOverridesError={form.setModelOverridesError}
          />
          <UnknownFieldsEditor
            settings={form.unknownFields}
            onChange={form.handleUnknownSave}
            scope={scope}
            data-testid="unknown-fields-editor"
          />
        </>
      )}
    </div>
  )
}
