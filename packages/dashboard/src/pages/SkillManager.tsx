/**
 * SkillManager — Screen 8: CRUD for Claude Code skill definitions (Sprint 20 T20-3).
 * Sprint 58 T58-3: refactored from 804 LOC to thin orchestrator.
 *
 * Route: /skills
 * Sub-components: pages/skills/
 *   SkillCard.tsx, SkillEditModal.tsx, skill-format.tsx, useSkillSearch.ts
 *
 * Sprint 58 features:
 *   T58-4: Search (useSkillSearch) — debounced 300ms, URL ?q= sync
 *   T58-5: Loading skeleton — 3 shimmer cards
 *   T58-6: Empty state per scope
 *   T58-7: YAML validation (in SkillEditModal)
 *   T58-8: Clone button
 *   T58-9: Copy name button
 *   T58-10: Keyboard nav j/k/Enter/slash
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { client, CcmOfflineError, type SkillFile } from '../api/client'
import { qk } from '../lib/queryClient'
import { SaveBanner, type SaveBannerState } from './settings-shared/SaveBanner'
import { DangerousToggleModal } from './settings-shared/DangerousToggleModal'
import { SkillCard } from './skills/SkillCard'
import { SkillEditModal } from './skills/SkillEditModal'
import { useSkillSearch } from './skills/useSkillSearch'

// ─── Skeleton (T58-5) ─────────────────────────────────────────────────────────

function SkillSkeleton() {
  return (
    <div
      data-testid="skill-skeleton"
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
          width: 48,
          height: 18,
          borderRadius: 'var(--r-1)',
          flexShrink: 0,
          marginTop: 2,
        }}
      />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <span
          className="skeleton"
          style={{ display: 'block', height: 14, width: '25%', borderRadius: 'var(--r-1)' }}
        />
        <span
          className="skeleton"
          style={{ display: 'block', height: 12, width: '65%', borderRadius: 'var(--r-1)' }}
        />
      </div>
    </div>
  )
}

// ─── SkillManager ─────────────────────────────────────────────────────────────

export function SkillManager() {
  const qc = useQueryClient()
  const [banner, setBanner] = useState<SaveBannerState | null>(null)
  const [editTarget, setEditTarget] = useState<SkillFile | null>(null)
  const [isNewSkill, setIsNewSkill] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<SkillFile | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  // T58-4: Search
  const search = useSkillSearch()
  const searchRef = useRef<HTMLInputElement>(null)

  // T58-10: Keyboard nav
  const [focusedIdx, setFocusedIdx] = useState(-1)

  const { data, isLoading, error } = useQuery({
    queryKey: qk.skills.list('all'),
    queryFn: async () => (await client.skills.files.list('all')).data.items,
  })

  const skills = data ?? []
  const filteredSkills = useMemo(() => search.filterSkills(skills), [skills, search.debouncedQ])
  const isOffline = error instanceof CcmOfflineError

  useEffect(() => {
    setFocusedIdx(-1)
  }, [filteredSkills.length])

  const { data: detailData, isLoading: detailLoading } = useQuery({
    queryKey: qk.skills.detail(editTarget?.scope ?? '', editTarget?.name ?? ''),
    queryFn: async () => {
      if (!editTarget) return null
      return (await client.skills.files.get(editTarget.scope, editTarget.name)).data
    },
    enabled: editTarget != null && !isNewSkill,
  })

  const saveMutation = useMutation({
    mutationFn: async ({
      scope,
      name,
      data,
    }: {
      scope: 'project' | 'user'
      name: string
      data: Partial<SkillFile>
    }) => {
      setSaveError(null)
      await client.skills.files.save(scope, name, data)
    },
    onSuccess: () => {
      setBanner({ kind: 'success', message: 'Skill saved successfully.' })
      void qc.invalidateQueries({ queryKey: qk.skills.list() })
      setEditTarget(null)
      setIsNewSkill(false)
    },
    onError: (err) => {
      setSaveError(err instanceof Error ? err.message : 'Save failed.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async ({ scope, name }: { scope: 'project' | 'user'; name: string }) => {
      await client.skills.files.delete(scope, name)
    },
    onSuccess: () => {
      setBanner({ kind: 'success', message: 'Skill deleted.' })
      void qc.invalidateQueries({ queryKey: qk.skills.list() })
      setDeleteTarget(null)
    },
    onError: (err) => {
      setDeleteTarget(null)
      setBanner({ kind: 'error', message: err instanceof Error ? err.message : 'Delete failed.' })
    },
  })

  const handleEdit = useCallback((skill: SkillFile) => {
    setIsNewSkill(false)
    setEditTarget(skill)
    setSaveError(null)
  }, [])
  const handleNew = useCallback(() => {
    setIsNewSkill(true)
    setEditTarget({ name: '', description: '', scope: 'project' })
    setSaveError(null)
  }, [])

  // T58-8: Clone with -copy suffix
  const handleClone = useCallback((skill: SkillFile) => {
    setIsNewSkill(true)
    setSaveError(null)
    setEditTarget({ ...skill, name: `${skill.name}-copy` })
  }, [])

  const handleSave = useCallback(
    async (formData: Partial<SkillFile>) => {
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

  const editLoading = !isNewSkill && detailLoading
  const editInitial = useMemo(() => {
    if (isNewSkill)
      return {
        name: editTarget?.name ?? '',
        description: editTarget?.description ?? '',
        scope: editTarget?.scope ?? ('project' as const),
        ...(editTarget ?? {}),
      }
    if (detailData) return detailData
    return editTarget ?? { name: '', description: '', scope: 'project' as const }
  }, [isNewSkill, detailData, editTarget])

  const showEditModal = editTarget != null && (!editLoading || isNewSkill)
  const isModalOpen = showEditModal

  // T58-10: keyboard navigation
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
        setFocusedIdx((i) => Math.min(i + 1, filteredSkills.length - 1))
      } else if (e.key === 'k') {
        e.preventDefault()
        setFocusedIdx((i) => Math.max(i - 1, 0))
      } else if (e.key === 'Enter') {
        if (focusedIdx >= 0 && focusedIdx < filteredSkills.length) {
          const s = filteredSkills[focusedIdx]
          if (s) handleEdit(s)
        }
      }
    },
    [isModalOpen, filteredSkills, focusedIdx, handleEdit],
  )

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])

  return (
    <div data-testid="screen-skill-manager" style={{ padding: '18px 22px 28px' }}>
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
            manager / <span style={{ color: 'var(--ink-2)' }}>skills</span>
          </div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>Skills</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: '12.5px' }}>
            Claude Code skill definitions · {skills.length} skill{skills.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button
          data-testid="new-skill-btn"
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
          + New Skill
        </button>
      </div>

      {/* T58-4: Search bar */}
      <div style={{ marginBottom: '14px' }}>
        <input
          ref={searchRef}
          data-testid="skill-search-input"
          type="search"
          aria-label="Search skills"
          placeholder="Search skills by name or description…"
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

      <SaveBanner state={banner} onDismiss={() => setBanner(null)} data-testid="skill-banner" />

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

      {/* T58-5: Loading skeleton */}
      {isLoading && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <span data-testid="skills-loading" style={{ display: 'none' }} />
          <SkillSkeleton />
          <SkillSkeleton />
          <SkillSkeleton />
        </div>
      )}

      {/* T58-6: Empty state */}
      {!isLoading && filteredSkills.length === 0 && (
        <div
          data-testid={search.hasActiveFilter ? 'skills-filtered-empty' : 'skills-empty'}
          style={{ padding: '32px', textAlign: 'center', color: 'var(--ink-3)', fontSize: '12px' }}
        >
          {search.hasActiveFilter ? (
            `No skills match "${search.debouncedQ}"`
          ) : (
            <>
              No skills yet — click <strong>New Skill</strong> to create your first
            </>
          )}
        </div>
      )}

      {/* Skill cards */}
      {!isLoading && filteredSkills.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {filteredSkills.map((skill, idx) => (
            <SkillCard
              key={`${skill.scope}/${skill.name}`}
              skill={skill}
              onEdit={handleEdit}
              onDelete={setDeleteTarget}
              onClone={handleClone}
              focused={focusedIdx === idx}
            />
          ))}
        </div>
      )}

      {showEditModal && (
        <SkillEditModal
          initial={editInitial}
          isNew={isNewSkill}
          onClose={() => {
            setEditTarget(null)
            setIsNewSkill(false)
            setSaveError(null)
          }}
          onSave={handleSave}
          isSaving={saveMutation.isPending}
          saveError={saveError}
        />
      )}

      {deleteTarget != null && (
        <DangerousToggleModal
          label={`Delete: ${deleteTarget.name}`}
          fieldKey={deleteTarget.name}
          description={`This will permanently delete the "${deleteTarget.name}" skill definition. This cannot be undone.`}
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
