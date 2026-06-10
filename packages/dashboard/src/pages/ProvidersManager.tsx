/**
 * Providers — Sprint 50/50B FE for Sprint 13 BE provider profile CRUD.
 * Route: /providers
 *
 * Sprint 50B template-parity refactor (S19_ProviderConfig):
 *   - 3-column layout: Profiles list / Edit panel / Live JSON preview
 *   - Profile cards (name + active pill + type/scope/model pills)
 *   - Editor shows model mappings (default/sonnet/opus/haiku) + activate
 *   - Right rail: live JSON preview of settings.json env + activation warning
 *
 * Sprint 85 T85-FE-1: extracted ProvidersHeader, ProvidersToolbar → manager/ subdir.
 *   Removed duplicate previewEnv/formatTime (already in provider-format.ts).
 */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { client, type ProviderProfile, type ProviderProfileCreate } from '../api/client'
import {
  ProfileList,
  ProfileEditor,
  PreviewPanel,
  NewProviderModal,
  ConfirmDeleteModal,
  type Scope,
} from './providers/manager/ProvidersInternal'
import { ProvidersHeader } from './providers/manager/ProvidersHeader'
import { ProvidersToolbar } from './providers/manager/ProvidersToolbar'
import { qk } from '../lib/queryClient'
import { ProviderImportModal, detectProviderFromEnv } from './providers/ProviderImportModal'
import type { DetectedProvider } from './providers/ProviderImportModal'
import { useProvidersList } from './providers/useProvidersList'

export function ProvidersManager() {
  const qc = useQueryClient()
  const [scope, setScope] = useState<Scope>('global')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showNew, setShowNew] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<ProviderProfile | null>(null)
  const [importDetected, setImportDetected] = useState<DetectedProvider | null | 'none'>(null)
  const [importName, setImportName] = useState('')
  const [isImporting, setIsImporting] = useState(false)
  const [importBanner, setImportBanner] = useState<string | null>(null)

  const { data: providers = [], isLoading } = useQuery({
    queryKey: qk.providers.list(scope),
    queryFn: async () => (await client.providers.list(scope)).data,
  })

  const providersList = useProvidersList(providers)

  useEffect(() => {
    if (selectedId == null && providers.length > 0) {
      const active = providers.find((p) => p.isActive)
      setSelectedId((active ?? providers[0]!).id)
    }
  }, [providers, selectedId])

  const selected = providers.find((p) => p.id === selectedId) ?? null
  const activeProfile = providers.find((p) => p.isActive) ?? null

  const activateMutation = useMutation({
    mutationFn: async (id: string) => (await client.providers.activate(id)).data,
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.providers.list() }),
  })

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => client.providers.delete(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.providers.list() })
      setConfirmDelete(null)
      setSelectedId(null)
    },
  })

  const activeCount = providers.filter((p) => p.isActive).length

  async function handleImportClick() {
    try {
      const res = await client.settings.get('user')
      const env = (res.data.known.env ?? {}) as Record<string, string>
      const detected = detectProviderFromEnv(env)
      if (!detected) {
        setImportDetected('none')
        setImportName('')
      } else {
        setImportDetected(detected)
        const baseName = detected.suggestedName
        const conflict = providers.some((p) => p.name === baseName)
        setImportName(conflict ? `${baseName} 2` : baseName)
      }
    } catch {
      setImportBanner('Failed to read settings.json')
    }
  }

  async function handleImportConfirm() {
    if (!importDetected || importDetected === 'none') return
    setIsImporting(true)
    try {
      const body: ProviderProfileCreate = {
        name: importName.trim() || importDetected.suggestedName,
        providerType: importDetected.type,
        scope: 'global',
        authType:
          importDetected.type === 'bedrock'
            ? 'aws'
            : importDetected.type === 'vertex'
              ? 'gcp'
              : 'api_key',
        modelMappings: { sonnet: '', opus: '', haiku: '' },
      }
      await client.providers.create(body)
      void qc.invalidateQueries({ queryKey: qk.providers.list() })
      setImportDetected(null)
      setImportBanner(`✓ Imported as Provider profile '${body.name}'`)
      setTimeout(() => setImportBanner(null), 5000)
    } catch (err) {
      setImportBanner(err instanceof Error ? err.message : 'Import failed')
    } finally {
      setIsImporting(false)
    }
  }

  return (
    <div data-testid="screen-providers" style={{ padding: '18px 22px 28px' }}>
      {/* Import success/error banner */}
      {importBanner && (
        <div
          data-testid="provider-import-success"
          style={{
            padding: '8px 14px',
            marginBottom: '12px',
            background: importBanner.startsWith('✓') ? 'var(--ok-soft)' : 'var(--err-soft)',
            border: `1px solid ${importBanner.startsWith('✓') ? '#2a4a2c' : 'var(--err)'}`,
            borderRadius: 'var(--r-2)',
            fontSize: '12px',
            color: importBanner.startsWith('✓') ? 'var(--ok)' : 'var(--err)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>{importBanner}</span>
          <button
            onClick={() => setImportBanner(null)}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'inherit',
              fontSize: '14px',
            }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Import modal */}
      {importDetected != null && (
        <ProviderImportModal
          detected={importDetected}
          importName={importName}
          isImporting={isImporting}
          onNameChange={setImportName}
          onConfirm={() => void handleImportConfirm()}
          onClose={() => setImportDetected(null)}
        />
      )}

      {/* Page header */}
      <ProvidersHeader
        profileCount={providers.length}
        activeCount={activeCount}
        onImportClick={() => void handleImportClick()}
        onNewClick={() => setShowNew(true)}
      />

      {/* Search + sort + scope */}
      <ProvidersToolbar
        searchValue={providersList.searchInputValue}
        onSearchChange={providersList.setSearchInputValue}
        sort={providersList.sort}
        onSortChange={providersList.setSort}
        scope={scope}
        onScopeChange={(s) => {
          setScope(s)
          setSelectedId(null)
        }}
      />

      {isLoading ? (
        <div style={{ padding: '24px', textAlign: 'center', color: 'var(--ink-3)' }}>
          Loading providers…
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr 340px', gap: '14px' }}>
          <ProfileList
            profiles={providersList.filtered}
            scope={scope}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
          <ProfileEditor
            profile={selected}
            onActivate={() => selected && activateMutation.mutate(selected.id)}
            activatePending={activateMutation.isPending}
            onDelete={() => selected && setConfirmDelete(selected)}
          />
          <PreviewPanel selected={selected} active={activeProfile} />
        </div>
      )}

      {showNew && (
        <NewProviderModal
          scope={scope}
          onClose={() => setShowNew(false)}
          onCreated={() => {
            setShowNew(false)
            void qc.invalidateQueries({ queryKey: qk.providers.list() })
          }}
        />
      )}

      {confirmDelete && (
        <ConfirmDeleteModal
          provider={confirmDelete}
          onClose={() => setConfirmDelete(null)}
          onConfirm={() => deleteMutation.mutate(confirmDelete.id)}
          pending={deleteMutation.isPending}
        />
      )}
    </div>
  )
}
