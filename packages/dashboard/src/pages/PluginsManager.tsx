/**
 * PluginsManager — Screen 17: Plugin + Marketplace Manager (Sprint 22 T22-3).
 * Route: /plugins
 *
 * Two-section page:
 * 1. Marketplaces — list, add, delete (reserved: claude-plugins-official)
 * 2. Installed Plugins — grouped by marketplace, enable toggle, remove
 *
 * Key deltas vs Sprint 21 McpServerManager:
 *   - Dual-section layout on one page
 *   - Optimistic toggle for plugin enable/disable
 *   - Install format validation: <name>@<marketplace>
 *   - Reserved marketplace claude-plugins-official: Delete disabled
 */
import { useCallback, useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { client, CcmOfflineError, type MarketplaceEntry, type PluginEntry } from '../api/client'
import { qk } from '../lib/queryClient'
import { SaveBanner, type SaveBannerState } from './settings-shared/SaveBanner'
import { DangerousToggleModal } from './settings-shared/DangerousToggleModal'
import { useEscapeKey } from '../hooks/useEscapeKey'
import { usePluginSearch, PLUGIN_TYPE_OPTIONS } from './plugins/usePluginSearch'
import { AddMarketplaceModal, MarketplacesSection, PluginsSection } from './plugins/PluginsInternal'

// ─── Main PluginsManager ──────────────────────────────────────────────────────

export function PluginsManager() {
  const qc = useQueryClient()
  const [banner, setBanner] = useState<SaveBannerState | null>(null)
  const [showAddMarketplace, setShowAddMarketplace] = useState(false)
  const [deleteMarketplace, setDeleteMarketplace] = useState<MarketplaceEntry | null>(null)
  const [addMktSaveError, setAddMktSaveError] = useState<string | null>(null)
  // Optimistic plugin states
  const [optimisticToggles, setOptimisticToggles] = useState<Record<string, boolean>>({})

  // Fetch marketplaces
  const {
    data: mktData,
    isLoading: mktLoading,
    error: mktError,
  } = useQuery({
    queryKey: qk.plugins.marketplaces('all'),
    queryFn: async () => (await client.plugins.marketplaces.list('all')).data.items,
  })

  // Fetch installed plugins
  const { data: pluginData, isLoading: pluginLoading } = useQuery({
    queryKey: qk.plugins.installed('all'),
    queryFn: async () => (await client.plugins.installed.list('all')).data.items,
  })

  const marketplaces = mktData ?? []
  const basePlugins = pluginData ?? []
  const isOffline = mktError instanceof CcmOfflineError

  // Apply optimistic toggles
  const plugins = useMemo(
    () =>
      basePlugins.map((p) => ({
        ...p,
        enabled: optimisticToggles[p.key] !== undefined ? optimisticToggles[p.key]! : p.enabled,
      })),
    [basePlugins, optimisticToggles],
  )

  // T63-6: Search + filter
  const pluginSearch = usePluginSearch(plugins)

  const marketplaceNames = marketplaces.map((m) => m.name)
  const totalPlugins = plugins.length
  const totalMarketplaces = marketplaces.length

  // Add marketplace mutation
  const addMarketplaceMutation = useMutation({
    mutationFn: async ({ name, repo }: { name: string; repo: string }) => {
      setAddMktSaveError(null)
      await client.plugins.marketplaces.save('user', name, { source: { type: 'github', repo } })
    },
    onSuccess: () => {
      setBanner({ kind: 'success', message: 'Marketplace added.' })
      void qc.invalidateQueries({ queryKey: qk.plugins.marketplaces() })
      setShowAddMarketplace(false)
    },
    onError: (err) =>
      setAddMktSaveError(err instanceof Error ? err.message : 'Failed to add marketplace.'),
  })

  // Delete marketplace mutation
  const deleteMarketplaceMutation = useMutation({
    mutationFn: async ({ scope, name }: { scope: 'user' | 'project'; name: string }) => {
      await client.plugins.marketplaces.delete(scope, name)
    },
    onSuccess: () => {
      setBanner({ kind: 'success', message: 'Marketplace removed.' })
      void qc.invalidateQueries({ queryKey: qk.plugins.marketplaces() })
      setDeleteMarketplace(null)
    },
    onError: (err) => {
      setDeleteMarketplace(null)
      setBanner({ kind: 'error', message: err instanceof Error ? err.message : 'Delete failed.' })
    },
  })

  // Toggle plugin (optimistic)
  const toggleMutation = useMutation({
    mutationFn: async ({ plugin, enabled }: { plugin: PluginEntry; enabled: boolean }) => {
      await client.plugins.installed.toggle(plugin.scope, plugin.key, enabled)
    },
    onSuccess: (_, { plugin, enabled }) => {
      setOptimisticToggles((prev) => {
        const n = { ...prev }
        delete n[plugin.key]
        return n
      })
      void qc.invalidateQueries({ queryKey: qk.plugins.installed() })
      setBanner({ kind: 'success', message: `${plugin.name} ${enabled ? 'enabled' : 'disabled'}.` })
    },
    onError: (err, { plugin, enabled }) => {
      // Revert optimistic
      setOptimisticToggles((prev) => {
        const n = { ...prev }
        delete n[plugin.key]
        return n
      })
      setBanner({ kind: 'error', message: err instanceof Error ? err.message : 'Toggle failed.' })
    },
  })

  const handleToggle = useCallback(
    (plugin: PluginEntry) => {
      const newEnabled = !plugin.enabled
      // Optimistic flip
      setOptimisticToggles((prev) => ({ ...prev, [plugin.key]: newEnabled }))
      toggleMutation.mutate({ plugin, enabled: newEnabled })
    },
    [toggleMutation],
  )

  // Install plugin
  const handleInstall = useCallback(
    async (spec: string) => {
      const [name, marketplace] = spec.split('@')
      const scope = 'user' as const
      await client.plugins.installed.toggle(scope, spec, true)
      void qc.invalidateQueries({ queryKey: qk.plugins.installed() })
      setBanner({ kind: 'success', message: `Installed ${name} from ${marketplace}.` })
    },
    [qc],
  )

  return (
    <div data-testid="screen-plugins-manager" style={{ padding: '18px 22px 28px' }}>
      {/* Header */}
      <div
        style={{
          paddingBottom: '14px',
          marginBottom: '16px',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '11px',
            color: 'var(--ink-3)',
            marginBottom: '4px',
          }}
        >
          manager / <span style={{ color: 'var(--ink-2)' }}>plugins</span>
        </div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>Plugins</h1>
        {/* T63-5: aggregated subtitle */}
        <p
          data-testid="plugin-summary"
          style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}
        >
          {totalPlugins} plugin{totalPlugins !== 1 ? 's' : ''} ·{' '}
          <strong>{plugins.filter((p) => p.enabled).length} enabled</strong> · {totalMarketplaces}{' '}
          marketplace{totalMarketplaces !== 1 ? 's' : ''}
        </p>
      </div>

      <SaveBanner state={banner} onDismiss={() => setBanner(null)} data-testid="plugins-banner" />

      {/* T63-6: Search + type filter */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '14px', flexWrap: 'wrap' }}>
        <input
          data-testid="plugin-search-input"
          type="search"
          aria-label="Search plugins"
          value={pluginSearch.searchInputValue}
          onChange={(e) => pluginSearch.setSearchInputValue(e.target.value)}
          placeholder="Search plugins by name or marketplace…"
          style={{
            flex: 1,
            minWidth: '200px',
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
        <select
          data-testid="plugin-type-filter"
          value={pluginSearch.typeFilter}
          onChange={(e) =>
            pluginSearch.setTypeFilter(e.target.value as typeof pluginSearch.typeFilter)
          }
          aria-label="Filter by type"
          style={{
            padding: '7px 10px',
            fontSize: '12px',
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-2)',
            color: 'var(--ink-1)',
            cursor: 'pointer',
          }}
        >
          {PLUGIN_TYPE_OPTIONS.map((t) => (
            <option key={t} value={t}>
              {t === 'all' ? 'All types' : t}
            </option>
          ))}
        </select>
      </div>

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

      {/* Marketplaces section */}
      <div style={{ marginBottom: '22px' }}>
        <MarketplacesSection
          marketplaces={marketplaces}
          isLoading={mktLoading}
          onAdd={() => setShowAddMarketplace(true)}
          onDelete={setDeleteMarketplace}
        />
      </div>

      {/* Plugins section */}
      <PluginsSection
        plugins={plugins}
        isLoading={pluginLoading}
        marketplaceNames={marketplaceNames}
        onToggle={handleToggle}
        onInstall={handleInstall}
      />

      {/* Add Marketplace modal */}
      {showAddMarketplace && (
        <AddMarketplaceModal
          onClose={() => {
            setShowAddMarketplace(false)
            setAddMktSaveError(null)
          }}
          onSave={async (name, repo) => {
            await addMarketplaceMutation.mutateAsync({ name, repo })
          }}
          isSaving={addMarketplaceMutation.isPending}
          saveError={addMktSaveError}
        />
      )}

      {/* Delete Marketplace confirm */}
      {deleteMarketplace != null && (
        <DangerousToggleModal
          label={`Remove: ${deleteMarketplace.name}`}
          fieldKey={deleteMarketplace.name}
          description={`This will remove the marketplace "${deleteMarketplace.name}" (${deleteMarketplace.source.repo}). Installed plugins from this marketplace will no longer receive updates.`}
          enabling={false}
          onConfirm={() =>
            deleteMarketplaceMutation.mutate({
              scope: deleteMarketplace.scope as 'user' | 'project',
              name: deleteMarketplace.name,
            })
          }
          onCancel={() => setDeleteMarketplace(null)}
        />
      )}
    </div>
  )
}
