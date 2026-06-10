/**
 * McpServerManager — Screen 9: CRUD for MCP server entries in settings.json (Sprint 21 T21-3).
 * Sprint 59 T59-3: refactored from 903 LOC to thin orchestrator.
 *
 * Route: /mcp
 * Sub-components: pages/mcp/
 *   ServerCard.tsx, ServerEditModal.tsx, mcp-format.tsx, useMcpSearch.ts
 *
 * Sprint 59 features:
 *   T59-4: Search — debounced 300ms, URL ?q= sync
 *   T59-5: Loading skeleton — 3 shimmer cards
 *   T59-6: Empty state
 *   T59-7: JSON validation (in ServerEditModal)
 *   T59-8: Clone button
 *   T59-9: Copy name button
 *   T59-10: Keyboard nav j/k/Enter/slash
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueries, useMutation, useQueryClient } from '@tanstack/react-query'
import { client, CcmOfflineError, type McpServerEntry, type McpServerType } from '../api/client'
import { qk } from '../lib/queryClient'
import { SaveBanner, type SaveBannerState } from './settings-shared/SaveBanner'
import { DangerousToggleModal } from './settings-shared/DangerousToggleModal'
import { ServerCard } from './mcp/ServerCard'
import { ServerEditModal } from './mcp/ServerEditModal'
import { useMcpSearch } from './mcp/useMcpSearch'
import { RESERVED_SERVERS } from './mcp/mcp-format'

// ─── Skeleton (T59-5) ─────────────────────────────────────────────────────────

function McpSkeleton() {
  return (
    <div
      data-testid="mcp-skeleton"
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
          width: 40,
          height: 18,
          borderRadius: '999px',
          flexShrink: 0,
          marginTop: 2,
        }}
      />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <span
          className="skeleton"
          style={{ display: 'block', height: 14, width: '20%', borderRadius: 'var(--r-1)' }}
        />
        <span
          className="skeleton"
          style={{ display: 'block', height: 12, width: '55%', borderRadius: 'var(--r-1)' }}
        />
      </div>
    </div>
  )
}

// ─── McpServerManager ─────────────────────────────────────────────────────────

export function McpServerManager() {
  const qc = useQueryClient()
  const [banner, setBanner] = useState<SaveBannerState | null>(null)
  const [editTarget, setEditTarget] = useState<McpServerEntry | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<McpServerEntry | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  // T59-4: Search
  const search = useMcpSearch()
  const searchRef = useRef<HTMLInputElement>(null)

  // T59-10: Keyboard nav
  const [focusedIdx, setFocusedIdx] = useState(-1)

  const { data, isLoading, error } = useQuery({
    queryKey: qk.mcpServers.list('all'),
    queryFn: async () => (await client.mcp.servers.list('all')).data.items,
  })

  const servers = data ?? []
  const filteredServers = useMemo(() => search.filterServers(servers), [servers, search.debouncedQ])
  const isOffline = error instanceof CcmOfflineError

  // T61E-3: Aggregate status counts from per-card queries
  const statusQueries = useQueries({
    queries: servers.map((s) => ({
      queryKey: qk.mcpServers.status(s.scope as 'user' | 'project', s.name),
      queryFn: async () =>
        (await client.mcp.servers.status(s.scope as 'user' | 'project', s.name)).data,
      staleTime: 30_000,
      retry: false,
    })),
  })
  const statusCounts = useMemo(() => {
    let connected = 0,
      errored = 0,
      disabled = 0
    for (const q of statusQueries) {
      if (q.data?.status === 'connected') connected++
      else if (q.data?.status === 'error') errored++
      else if (q.data?.status === 'disabled') disabled++
    }
    return { connected, errored, disabled }
  }, [statusQueries])

  // T61E-6: Reconnect all — invalidate all status queries
  const [isReconnecting, setIsReconnecting] = useState(false)
  const handleReconnectAll = () => {
    setIsReconnecting(true)
    void qc.invalidateQueries({ queryKey: qk.mcpServers.allStatuses() }).then(() => {
      setIsReconnecting(false)
    })
  }

  useEffect(() => {
    setFocusedIdx(-1)
  }, [filteredServers.length])

  const { data: detailData, isLoading: detailLoading } = useQuery({
    queryKey: qk.mcpServers.detail(editTarget?.scope ?? '', editTarget?.name ?? ''),
    queryFn: async () => {
      if (!editTarget) return null
      return (await client.mcp.servers.get(editTarget.scope, editTarget.name)).data
    },
    enabled: editTarget != null && !isNew,
  })

  const saveMutation = useMutation({
    mutationFn: async ({
      scope,
      name,
      data,
    }: {
      scope: 'user' | 'project'
      name: string
      data: Partial<McpServerEntry>
    }) => {
      setSaveError(null)
      await client.mcp.servers.save(scope, name, data)
    },
    onSuccess: () => {
      setBanner({ kind: 'success', message: 'MCP server saved.' })
      void qc.invalidateQueries({ queryKey: qk.mcpServers.list() })
      setEditTarget(null)
      setIsNew(false)
    },
    onError: (err) => setSaveError(err instanceof Error ? err.message : 'Save failed.'),
  })

  const deleteMutation = useMutation({
    mutationFn: async ({ scope, name }: { scope: 'user' | 'project'; name: string }) => {
      await client.mcp.servers.delete(scope, name)
    },
    onSuccess: () => {
      setBanner({ kind: 'success', message: 'MCP server deleted.' })
      void qc.invalidateQueries({ queryKey: qk.mcpServers.list() })
      setDeleteTarget(null)
    },
    onError: (err) => {
      setDeleteTarget(null)
      setBanner({
        kind: 'error',
        message:
          err instanceof CcmOfflineError
            ? 'CCM server unreachable.'
            : err instanceof Error
              ? err.message.includes('403')
                ? 'Cannot delete protected MCP server.'
                : err.message
              : 'Delete failed.',
      })
    },
  })

  const handleEdit = useCallback((server: McpServerEntry) => {
    setIsNew(false)
    setEditTarget(server)
    setSaveError(null)
  }, [])
  const handleNew = useCallback(() => {
    setIsNew(true)
    setEditTarget({ name: '', type: 'stdio', scope: 'user' })
    setSaveError(null)
  }, [])

  // T59-8: Clone with -copy suffix
  const handleClone = useCallback((server: McpServerEntry) => {
    setIsNew(true)
    setSaveError(null)
    setEditTarget({ ...server, name: `${server.name}-copy` })
  }, [])

  const handleSave = useCallback(
    async (formData: Partial<McpServerEntry>) => {
      const name = formData.name ?? editTarget?.name ?? ''
      const scope = editTarget?.scope ?? 'user'
      if (!name.trim()) {
        setSaveError('Name is required')
        return
      }
      await saveMutation.mutateAsync({ scope, name: name.trim(), data: formData })
    },
    [editTarget, saveMutation],
  )

  const editLoading = !isNew && detailLoading
  const editInitial = useMemo(() => {
    if (isNew)
      return {
        name: editTarget?.name ?? '',
        type: editTarget?.type ?? ('stdio' as McpServerType),
        scope: editTarget?.scope ?? ('user' as const),
        ...(editTarget ?? {}),
      }
    if (detailData) return detailData
    return editTarget ?? { name: '', type: 'stdio' as McpServerType, scope: 'user' as const }
  }, [isNew, detailData, editTarget])

  const showEditModal = editTarget != null && (!editLoading || isNew)
  const isModalOpen = showEditModal

  // T59-10: keyboard navigation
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
        setFocusedIdx((i) => Math.min(i + 1, filteredServers.length - 1))
      } else if (e.key === 'k') {
        e.preventDefault()
        setFocusedIdx((i) => Math.max(i - 1, 0))
      } else if (e.key === 'Enter') {
        if (focusedIdx >= 0 && focusedIdx < filteredServers.length) {
          const s = filteredServers[focusedIdx]
          if (s) handleEdit(s)
        }
      }
    },
    [isModalOpen, filteredServers, focusedIdx, handleEdit],
  )

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])

  return (
    <div data-testid="screen-mcp-manager" style={{ padding: '18px 22px 28px' }}>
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
            manager / <span style={{ color: 'var(--ink-2)' }}>mcp servers</span>
          </div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>MCP Servers</h1>
          {/* T61E-3: Aggregated status subtitle */}
          <p
            data-testid="mcp-status-summary"
            style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}
          >
            {servers.length === 0
              ? 'No MCP servers configured'
              : `${servers.length} configured · ${statusCounts.connected} connected · ${statusCounts.errored} error · ${statusCounts.disabled} disabled`}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {/* T61E-6: Reconnect all */}
          {servers.length > 0 && (
            <button
              data-testid="mcp-reconnect-all"
              onClick={handleReconnectAll}
              disabled={isReconnecting}
              title="Re-check all MCP server connections"
              style={{
                padding: '6px 12px',
                fontSize: '12px',
                background: 'var(--bg-3)',
                color: 'var(--ink-2)',
                border: '1px solid var(--border-strong)',
                borderRadius: 'var(--r-2)',
                cursor: isReconnecting ? 'not-allowed' : 'pointer',
                opacity: isReconnecting ? 0.6 : 1,
              }}
            >
              {isReconnecting ? '↻ Checking…' : '↺ Reconnect all'}
            </button>
          )}
          <button
            data-testid="new-server-btn"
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
            + New MCP Server
          </button>
        </div>
      </div>

      {/* T59-4: Search */}
      <div style={{ marginBottom: '14px' }}>
        <input
          ref={searchRef}
          data-testid="mcp-search-input"
          type="search"
          aria-label="Search MCP servers"
          placeholder="Search servers by name or command…"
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

      <SaveBanner state={banner} onDismiss={() => setBanner(null)} data-testid="mcp-banner" />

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

      {/* T59-5: Loading skeleton */}
      {isLoading && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <span data-testid="mcp-loading" style={{ display: 'none' }} />
          <McpSkeleton />
          <McpSkeleton />
          <McpSkeleton />
        </div>
      )}

      {/* T59-6: Empty state */}
      {!isLoading && filteredServers.length === 0 && (
        <div
          data-testid={search.hasActiveFilter ? 'mcp-filtered-empty' : 'mcp-empty'}
          style={{ padding: '32px', textAlign: 'center', color: 'var(--ink-3)', fontSize: '12px' }}
        >
          {search.hasActiveFilter ? (
            `No MCP servers match "${search.debouncedQ}"`
          ) : (
            <>
              No MCP servers configured. Run{' '}
              <code style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>ccm init</code> to
              auto-register CCM.
            </>
          )}
        </div>
      )}

      {/* Server cards */}
      {!isLoading && filteredServers.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {filteredServers.map((server, idx) => (
            <ServerCard
              key={`${server.scope}/${server.name}`}
              server={server}
              onEdit={handleEdit}
              onDelete={setDeleteTarget}
              onClone={handleClone}
              focused={focusedIdx === idx}
            />
          ))}
        </div>
      )}

      {showEditModal && (
        <ServerEditModal
          initial={editInitial}
          isNew={isNew}
          onClose={() => {
            setEditTarget(null)
            setIsNew(false)
            setSaveError(null)
          }}
          onSave={handleSave}
          isSaving={saveMutation.isPending}
          saveError={saveError}
        />
      )}

      {deleteTarget != null && !RESERVED_SERVERS.has(deleteTarget.name) && (
        <DangerousToggleModal
          label={`Delete: ${deleteTarget.name}`}
          fieldKey={deleteTarget.name}
          description={`This will permanently remove "${deleteTarget.name}" from settings.json mcpServers. This cannot be undone.`}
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
