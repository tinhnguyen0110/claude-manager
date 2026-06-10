/**
 * SettingsFeatureFlags — Feature Flags & Behavior screen (Sprint 12 T12-1).
 * Route: /settings/feature-flags (lazy-loaded)
 * Sprint 74 T74-1: refactored — SECTIONS_LEGACY removed, helpers/sub-components extracted.
 * Sprint 84 T84-FE-2: extracted slider/number/text/segmented renderers + SectionCard → feature-flags/.
 *
 * Sub-modules: pages/feature-flags/
 *   flag-config.ts          (SECTIONS, FlagField, Section)
 *   flag-helpers.ts         (boolToEnv, getFieldValue, setFieldValue)
 *   FlagToggleRow.tsx       (toggle)
 *   FlagSliderRow.tsx       (slider)
 *   FlagNumberRow.tsx       (number)
 *   FlagTextRow.tsx         (text)
 *   FlagSegmentedRow.tsx    (segmented)
 *   SectionCard.tsx         (section card wrapper)
 *   useFeatureFlags.ts      (all state + data-fetching hook)
 *
 * SAVE DISCIPLINE (unchanged):
 * - Dangerous flags: typed-confirm modal → immediate PUT
 * - All other fields: debounced 500ms PUT
 */
import { useQueryClient } from '@tanstack/react-query'
import { client } from '../api/client'
import { qk } from '../lib/queryClient'
import { ScopeToggle, type Scope as ScopeToggleScope } from '../components/ScopeToggle'
import { UnknownFieldsEditor } from '../components/UnknownFieldsEditor'
import { SaveBanner } from './settings-shared/SaveBanner'
import { DangerousToggleModal } from './settings-shared/DangerousToggleModal'
import { SECTIONS } from './feature-flags/flag-config'
import type { SettingsScope } from '../api/client'
import { SectionCard } from './feature-flags/SectionCard'
import { useFeatureFlags } from './feature-flags/useFeatureFlags'

// ─── Scope helpers ────────────────────────────────────────────────────────────

function toScopeToggle(s: SettingsScope): ScopeToggleScope {
  return s as ScopeToggleScope
}
function fromScopeToggle(s: ScopeToggleScope): SettingsScope {
  return s as SettingsScope
}

// ─── Reset to defaults ────────────────────────────────────────────────────────

function buildDefaults() {
  const defaultEnv: Record<string, string> = {}
  const defaultKnown: Partial<
    import('@ccm/contracts/generated/api-types').components['schemas']['SettingsKnown']
  > = {}
  const defaultUnknown: Record<string, unknown> = {}
  SECTIONS.flatMap((s) => s.fields).forEach((f) => {
    if (f.defaultValue !== undefined) {
      if (f.bucket === 'env') {
        defaultEnv[f.key] =
          typeof f.defaultValue === 'boolean'
            ? f.defaultValue
              ? '1'
              : '0'
            : String(f.defaultValue)
      } else if (f.bucket === 'known') {
        ;(defaultKnown as Record<string, unknown>)[f.key] = f.defaultValue
      } else {
        defaultUnknown[f.key] = f.defaultValue
      }
    }
  })
  return { defaultEnv, defaultKnown, defaultUnknown }
}

// ─── Main component ───────────────────────────────────────────────────────────

export function SettingsFeatureFlags() {
  const qc = useQueryClient()
  const {
    scope,
    setScope,
    banner,
    setBanner,
    searchQ,
    setSearchQ,
    envState,
    setEnvState,
    knownState,
    setKnownState,
    unknownState,
    setUnknownState,
    dangerPending,
    handleDangerConfirm,
    handleDangerCancel,
    handleToggle,
    handleChange,
    buildPayload,
    isLoading,
    isOffline,
    saveMutation,
    enabledCount,
    experimentalEnabledCount,
    getNumberError,
    hasValidationErrors,
    unknownFieldsForEditor,
  } = useFeatureFlags()

  function handleResetToDefaults() {
    const { defaultEnv, defaultKnown, defaultUnknown } = buildDefaults()
    setEnvState((prev) => ({ ...prev, ...defaultEnv }))
    setKnownState((prev) => ({ ...prev, ...defaultKnown }))
    setUnknownState((prev) => ({ ...prev, ...defaultUnknown }))
    setBanner({ kind: 'success', message: 'Flags reset to defaults. Click Save to persist.' })
  }

  return (
    <div data-testid="screen-feature-flags" style={{ padding: '18px 22px 28px' }}>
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
            claude settings / <span style={{ color: 'var(--ink-2)' }}>feature flags</span>
          </div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0, letterSpacing: '-.01em' }}>
            Feature flags
          </h1>
          <p
            data-testid="feature-flags-subtitle"
            style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}
          >
            Boolean and tuning env vars · <strong>{enabledCount} enabled</strong>
            {experimentalEnabledCount > 0 && (
              <>
                {' '}
                ·{' '}
                <span style={{ color: 'var(--accent)' }}>
                  {experimentalEnabledCount} experimental
                </span>
              </>
            )}
            {' · '}changes take effect on next session
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            data-testid="reset-to-defaults-btn"
            onClick={handleResetToDefaults}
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
            ↺ Reset to defaults
          </button>
          <button
            data-testid="save-feature-flags"
            onClick={() => saveMutation.mutate(buildPayload())}
            disabled={saveMutation.isPending || hasValidationErrors || isOffline}
            style={{
              padding: '6px 18px',
              fontSize: '13px',
              background: 'var(--accent)',
              color: '#1a0d07',
              border: '1px solid var(--accent-deep)',
              borderRadius: 'var(--r-2)',
              cursor: saveMutation.isPending ? 'not-allowed' : 'pointer',
              fontWeight: 600,
            }}
          >
            {saveMutation.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      {/* Scope toggle */}
      <div style={{ marginBottom: '14px' }}>
        <ScopeToggle
          value={toScopeToggle(scope)}
          onChange={(s) => {
            setScope(fromScopeToggle(s))
            setBanner(null)
          }}
          data-testid="scope-toggle"
        />
      </div>

      {/* Search */}
      <div style={{ marginBottom: '14px' }}>
        <input
          data-testid="feature-flags-search"
          type="search"
          aria-label="Search flags"
          value={searchQ}
          onChange={(e) => setSearchQ(e.target.value)}
          placeholder="Search by name or env var…"
          style={{
            width: '100%',
            maxWidth: '380px',
            padding: '7px 12px',
            fontSize: '13px',
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-2)',
            color: 'var(--ink-1)',
            fontFamily: 'var(--font-mono)',
            boxSizing: 'border-box',
          }}
        />
      </div>

      {/* Offline / loading */}
      {isOffline && (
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
      {isLoading && !isOffline && (
        <div style={{ color: 'var(--ink-3)', fontSize: '12px', marginBottom: '12px' }}>
          Loading settings…
        </div>
      )}

      <SaveBanner
        state={banner}
        onDismiss={() => setBanner(null)}
        data-testid="feature-flags-banner"
      />

      {/* Sticky TOC */}
      <div
        data-testid="feature-flags-toc"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 10,
          background: 'var(--bg-0)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          gap: '4px',
          padding: '6px 0',
          marginBottom: '16px',
          overflowX: 'auto',
        }}
      >
        {SECTIONS.map((section) => (
          <a
            key={section.id}
            href={`#section-${section.id}`}
            data-testid={`toc-link-${section.id}`}
            style={{
              padding: '4px 10px',
              fontSize: '11.5px',
              background: section.dangerZone ? 'var(--warn-soft)' : 'var(--bg-2)',
              color: section.dangerZone ? 'var(--warn)' : 'var(--ink-2)',
              border: `1px solid ${section.dangerZone ? '#4a3a1f' : 'var(--border)'}`,
              borderRadius: '999px',
              textDecoration: 'none',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            {section.title}
          </a>
        ))}
      </div>

      {/* Section cards */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
        {SECTIONS.map((section) => (
          <SectionCard
            key={section.id}
            section={section}
            searchQ={searchQ}
            envState={envState}
            knownState={knownState}
            unknownState={unknownState}
            onToggle={handleToggle}
            onChange={handleChange}
            getNumberError={getNumberError}
          />
        ))}
      </div>

      {/* Unknown fields editor */}
      <div style={{ marginTop: '14px' }}>
        <UnknownFieldsEditor
          settings={unknownFieldsForEditor}
          onChange={async (fields) => {
            await client.settings.put(scope, { unknownFields: { ...unknownState, ...fields } })
            void qc.invalidateQueries({ queryKey: qk.settings.scope(scope) })
          }}
          scope={scope}
          data-testid="unknown-fields-editor"
        />
      </div>

      {/* Dangerous toggle modal */}
      {dangerPending != null && (
        <DangerousToggleModal
          label={dangerPending.field.label}
          fieldKey={dangerPending.field.key}
          description={dangerPending.field.desc}
          enabling={dangerPending.newValue}
          onConfirm={handleDangerConfirm}
          onCancel={handleDangerCancel}
        />
      )}
    </div>
  )
}
