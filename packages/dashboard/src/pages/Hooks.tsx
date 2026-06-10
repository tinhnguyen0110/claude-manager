/**
 * Hooks — Screen 6 part 1 (Sprint 9).
 *
 * Route: /hooks
 *
 * Sections (top → bottom):
 * 1. DriftBanner — DB vs settings.json sync status (T9-4)
 * 2. HookLibrary — 5 built-in templates (T9-2)
 * 3. ActiveHooksList — installed hooks table (T9-2)
 * 4. SettingsJsonViewer — collapsible hooks section of settings.json (T9-6)
 *
 * SSE: settings.changed → invalidates hooks.list, hooks.drift, hooks.viewer
 * "View settings.json" button → smooth-scrolls to bottom viewer card.
 */
import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { client } from '../api/client'
import { useSSE } from '../hooks/useSSE'
import { qk } from '../lib/queryClient'
import { HookLibrary } from './hooks/HookLibrary'
import { ActiveHooksList } from './hooks/ActiveHooksList'
import { DriftBanner } from './hooks/DriftBanner'
import { SettingsJsonViewer } from './hooks/SettingsJsonViewer'
import { RuleBuilder } from './RuleBuilder'
import type { HookDriftResult } from '../api/client'

export function Hooks() {
  const qc = useQueryClient()
  const viewerRef = useRef<HTMLDivElement>(null)
  const [hookScope, setHookScope] = useState<'global' | 'project'>('global')
  const [driftData, setDriftData] = useState<HookDriftResult | undefined>(undefined)

  // Sprint 43A T43A-1: data-driven subtitle counts
  const { data: hooksData } = useQuery({
    queryKey: qk.hooks.list(),
    queryFn: async () => (await client.hooks.list()).data,
  })
  const definitions = hooksData?.definitions ?? []
  const instances = hooksData?.instances ?? []
  const enabledCount = instances.filter((i) => i.enabled).length
  const globalCount = instances.filter((i) => i.scope === 'global').length
  const projectCount = instances.filter((i) => i.scope === 'project').length

  // SSE: invalidate on settings.changed
  const { events } = useSSE({ filter: { type: ['settings.changed'] }, maxEvents: 50 })
  const lastEventCount = useRef(0)
  useEffect(() => {
    const newEvents = events.slice(lastEventCount.current)
    lastEventCount.current = events.length
    if (newEvents.length === 0) return
    if (newEvents.some((e) => e.type === 'settings.changed')) {
      void qc.invalidateQueries({ queryKey: qk.hooks.list() })
      void qc.invalidateQueries({ queryKey: qk.hooks.drift(hookScope) })
      void qc.invalidateQueries({ queryKey: qk.hooks.viewer() })
    }
  }, [events, qc, hookScope])

  const handleViewSettingsJson = () => {
    viewerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleViewerScopeChange = (s: 'user' | 'project') => {
    // Map SettingsScope 'user'/'project' → hook Scope 'global'/'project'
    setHookScope(s === 'user' ? 'global' : 'project')
  }

  return (
    <div data-testid="screen-hooks" style={{ padding: '18px 22px 28px' }}>
      {/* Page header */}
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
            manager / <span style={{ color: 'var(--ink-2)' }}>hooks</span>
          </div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0, letterSpacing: '-.01em' }}>
            Hooks
          </h1>
          <p style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}>
            {/* Sprint 43A T43A-1: data-driven subtitle matching template s06 tone */}
            {hooksData != null ? (
              <>
                {definitions.length} hook definition{definitions.length !== 1 ? 's' : ''}
                {instances.length > 0 && ` · ${instances.length} installed in settings.json`}
                {enabledCount > 0 && ` · ${enabledCount} active`}
                {globalCount > 0 && ` · ${globalCount} global`}
                {projectCount > 0 && ` · ${projectCount} project`}
                {' · '}
                <span style={{ color: 'var(--ink-3)' }}>server-down failsafe enabled</span>
              </>
            ) : (
              'Tier 1 block/protect rules + SessionStart markers. Enforcement active Sprint 25.'
            )}
          </p>
        </div>
      </div>

      {/* T9-4: Drift banner */}
      <DriftBanner scope={hookScope} onDriftData={setDriftData} data-testid="drift-banner" />

      {/* T9-2: Hook library */}
      <div style={{ marginBottom: '20px' }}>
        {/* T56A-5: pass installed definition names so library can show "In use" badges */}
        <HookLibrary
          data-testid="hook-library"
          installedNames={new Set(definitions.map((d) => d.name))}
        />
      </div>

      {/* T9-2: Active hooks list */}
      <div style={{ marginBottom: '4px' }}>
        <ActiveHooksList
          {...(driftData != null ? { driftData } : {})}
          onViewSettingsJson={handleViewSettingsJson}
          data-testid="active-hooks-list"
        />
      </div>

      {/* T9-6: Settings viewer */}
      <SettingsJsonViewer
        scrollRef={viewerRef}
        onScopeChange={handleViewerScopeChange}
        data-testid="settings-json-viewer"
      />

      {/* Sprint 25C: Rule Builder */}
      <RuleBuilder />
    </div>
  )
}
