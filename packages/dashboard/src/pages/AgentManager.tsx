/**
 * AgentManager — Screen 7: CRUD for Claude Code agent definitions (Sprint 19 T19-3).
 * Sprint 57 T57-3: refactored from 941 LOC to thin orchestrator.
 *
 * Route: /agents (lazy-loaded)
 * Sub-components: pages/agents/
 *   AgentCard.tsx, AgentEditModal.tsx, agent-format.ts, useAgentSearch.ts
 *
 * Sprint 57 features:
 *   T57-4: Search (useAgentSearch) — debounced 300ms, URL ?q= sync
 *   T57-5: Loading skeleton — 3 shimmer cards
 *   T57-6: Empty state per scope
 *   T57-8: Clone button (onClone handler)
 *   T57-10: Keyboard nav j/k/Enter/slash
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { client, CcmOfflineError, type AgentFile } from '../api/client'
import { qk } from '../lib/queryClient'
import { SaveBanner, type SaveBannerState } from './settings-shared/SaveBanner'
import { DangerousToggleModal } from './settings-shared/DangerousToggleModal'
import { AgentCard } from './agents/AgentCard'
import { AgentEditModal } from './agents/AgentEditModal'
import { useAgentSearch } from './agents/useAgentSearch'
import { PROTECTED_AGENTS } from './agents/agent-format'

// ─── Skeleton (T57-5) ─────────────────────────────────────────────────────────

function AgentSkeleton() {
  return (
    <div
      data-testid="agent-skeleton"
      aria-busy="true"
      style={{
        background: 'var(--bg-2)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-3)',
        padding: '14px 16px',
        display: 'flex',
        gap: '12px',
        alignItems: 'flex-start',
      }}
    >
      <span
        className="skeleton"
        style={{
          display: 'block',
          width: 10,
          height: 10,
          borderRadius: '50%',
          marginTop: 3,
          flexShrink: 0,
        }}
      />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <span
          className="skeleton"
          style={{ display: 'block', height: 14, width: '30%', borderRadius: 'var(--r-1)' }}
        />
        <span
          className="skeleton"
          style={{ display: 'block', height: 12, width: '70%', borderRadius: 'var(--r-1)' }}
        />
      </div>
    </div>
  )
}

// ─── AgentManager ─────────────────────────────────────────────────────────────

export function AgentManager() {
  const qc = useQueryClient()
  const [banner, setBanner] = useState<SaveBannerState | null>(null)
  const [editTarget, setEditTarget] = useState<AgentFile | null>(null)
  const [isNewAgent, setIsNewAgent] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<AgentFile | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  // T57-4: Search
  const search = useAgentSearch()
  const searchRef = useRef<HTMLInputElement>(null)

  // T57-10: Keyboard nav focused card index
  const [focusedIdx, setFocusedIdx] = useState(-1)

  // Fetch agent list
  const { data, isLoading, error } = useQuery({
    queryKey: qk.agents.list('all'),
    queryFn: async () => (await client.agents.files.list('all')).data.items,
  })

  const agents = data ?? []
  const filteredAgents = useMemo(() => search.filterAgents(agents), [agents, search.debouncedQ])
  const isOffline = error instanceof CcmOfflineError

  // Reset focus on list change
  useEffect(() => {
    setFocusedIdx(-1)
  }, [filteredAgents.length])

  // Fetch detail for edit
  const { data: detailData, isLoading: detailLoading } = useQuery({
    queryKey: qk.agents.detail(editTarget?.scope ?? '', editTarget?.name ?? ''),
    queryFn: async () => {
      if (!editTarget) return null
      return (await client.agents.files.get(editTarget.scope, editTarget.name)).data
    },
    enabled: editTarget != null && !isNewAgent,
  })

  // Save mutation
  const saveMutation = useMutation({
    mutationFn: async ({
      scope,
      name,
      data,
    }: {
      scope: 'project' | 'user'
      name: string
      data: Partial<AgentFile>
    }) => {
      setSaveError(null)
      await client.agents.files.save(scope, name, data)
    },
    onSuccess: () => {
      setBanner({ kind: 'success', message: 'Agent saved successfully.' })
      void qc.invalidateQueries({ queryKey: qk.agents.list() })
      setEditTarget(null)
      setIsNewAgent(false)
    },
    onError: (err) => {
      setSaveError(err instanceof Error ? err.message : 'Save failed.')
    },
  })

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async ({ scope, name }: { scope: 'project' | 'user'; name: string }) => {
      await client.agents.files.delete(scope, name)
    },
    onSuccess: () => {
      setBanner({ kind: 'success', message: 'Agent deleted.' })
      void qc.invalidateQueries({ queryKey: qk.agents.list() })
      setDeleteTarget(null)
    },
    onError: (err) => {
      setDeleteTarget(null)
      setBanner({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message.includes('403')
              ? 'Cannot delete protected agent.'
              : err.message
            : 'Delete failed.',
      })
    },
  })

  const handleEdit = useCallback((agent: AgentFile) => {
    setIsNewAgent(false)
    setEditTarget(agent)
    setSaveError(null)
  }, [])
  const handleNew = useCallback(() => {
    setIsNewAgent(true)
    setEditTarget({ name: '', description: '', scope: 'project' })
    setSaveError(null)
  }, [])

  // T57-8: Clone — pre-fill with "-copy" suffix, isNew=true so name is editable
  const handleClone = useCallback((agent: AgentFile) => {
    setIsNewAgent(true)
    setSaveError(null)
    setEditTarget({ ...agent, name: `${agent.name}-copy` })
  }, [])

  const handleSave = useCallback(
    async (formData: Partial<AgentFile>) => {
      const name = formData.name ?? editTarget?.name ?? ''
      const scope = editTarget?.scope ?? 'project'
      if (!name.trim()) {
        setSaveError('Name is required')
        return
      }
      await saveMutation.mutateAsync({ scope, name: name.trim(), data: formData })
    },
    [editTarget, saveMutation],
  )

  const editLoading = !isNewAgent && detailLoading
  const editInitial = useMemo(() => {
    if (isNewAgent)
      return {
        name: editTarget?.name ?? '',
        description: editTarget?.description ?? '',
        scope: editTarget?.scope ?? ('project' as const),
        ...(editTarget ?? {}),
      }
    if (detailData) return detailData
    return editTarget ?? { name: '', description: '', scope: 'project' as const }
  }, [isNewAgent, detailData, editTarget])

  const showEditModal = editTarget != null && (!editLoading || isNewAgent)
  const isModalOpen = showEditModal

  // T57-10: keyboard navigation
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (isModalOpen) return
      const target = e.target as HTMLElement
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT'
      )
        return
      if (e.key === '/') {
        e.preventDefault()
        searchRef.current?.focus()
        return
      }
      if (e.key === 'j') {
        e.preventDefault()
        setFocusedIdx((i) => Math.min(i + 1, filteredAgents.length - 1))
      } else if (e.key === 'k') {
        e.preventDefault()
        setFocusedIdx((i) => Math.max(i - 1, 0))
      } else if (e.key === 'Enter') {
        if (focusedIdx >= 0 && focusedIdx < filteredAgents.length) {
          const a = filteredAgents[focusedIdx]
          if (a) handleEdit(a)
        }
      }
    },
    [isModalOpen, filteredAgents, focusedIdx, handleEdit],
  )

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])

  return (
    <div data-testid="screen-agent-manager" style={{ padding: '18px 22px 28px' }}>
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
            manager / <span style={{ color: 'var(--ink-2)' }}>agents</span>
          </div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>Agents</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}>
            Claude Code agent definitions · {agents.length} agent{agents.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button
          data-testid="new-agent-btn"
          onClick={handleNew}
          style={{
            padding: '6px 16px',
            fontSize: '12px',
            background: 'var(--accent)',
            color: '#1a0d07',
            border: '1px solid var(--accent-deep)',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
            fontWeight: 600,
          }}
        >
          + New Agent
        </button>
      </div>

      {/* T57-4: Search bar */}
      <div style={{ marginBottom: '14px' }}>
        <input
          ref={searchRef}
          data-testid="agent-search-input"
          type="search"
          aria-label="Search agents"
          placeholder="Search agents by name or description…"
          value={search.searchInputValue}
          onChange={(e) => search.setSearchInputValue(e.target.value)}
          style={{
            width: '100%',
            maxWidth: '400px',
            padding: '6px 10px',
            fontSize: '12px',
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-2)',
            color: 'var(--ink-1)',
            fontFamily: 'var(--font-mono)',
          }}
        />
      </div>

      <SaveBanner state={banner} onDismiss={() => setBanner(null)} data-testid="agent-banner" />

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

      {/* T57-5: Loading skeleton */}
      {isLoading && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {/* Back-compat: single agents-loading testid for existing test */}
          <span data-testid="agents-loading" style={{ display: 'none' }} />
          <AgentSkeleton />
          <AgentSkeleton />
          <AgentSkeleton />
        </div>
      )}

      {/* T57-6: Empty state */}
      {!isLoading && filteredAgents.length === 0 && (
        <div
          data-testid={search.hasActiveFilter ? 'agents-filtered-empty' : 'agents-empty'}
          style={{ padding: '32px', textAlign: 'center', color: 'var(--ink-3)', fontSize: '12px' }}
        >
          {search.hasActiveFilter ? (
            `No agents match "${search.debouncedQ}"`
          ) : (
            <>
              No agents yet — click <strong>New Agent</strong> to create your first
            </>
          )}
        </div>
      )}

      {/* Agent cards */}
      {!isLoading && filteredAgents.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {filteredAgents.map((agent, idx) => (
            <AgentCard
              key={`${agent.scope}/${agent.name}`}
              agent={agent}
              onEdit={handleEdit}
              onDelete={setDeleteTarget}
              onClone={handleClone}
              focused={focusedIdx === idx}
            />
          ))}
        </div>
      )}

      {/* Edit modal */}
      {showEditModal && (
        <AgentEditModal
          initial={editInitial}
          isNew={isNewAgent}
          onClose={() => {
            setEditTarget(null)
            setIsNewAgent(false)
            setSaveError(null)
          }}
          onSave={handleSave}
          isSaving={saveMutation.isPending}
          saveError={saveError}
        />
      )}

      {/* Delete confirm */}
      {deleteTarget != null && !PROTECTED_AGENTS.has(deleteTarget.name) && (
        <DangerousToggleModal
          label={`Delete: ${deleteTarget.name}`}
          fieldKey={deleteTarget.name}
          description={`This will permanently delete the "${deleteTarget.name}" agent definition. This cannot be undone.`}
          enabling={false}
          onConfirm={() =>
            deleteMutation.mutate({ scope: deleteTarget.scope, name: deleteTarget.name })
          }
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  )
}
