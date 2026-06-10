/**
 * AgentEditModal — edit/create agent modal (Sprint 57 T57-2 extraction).
 *
 * Sprint 57 T57-7: YAML validation — red banner + Save disabled when invalid.
 * Sprint 61C T61C-2: 6 sections with all spec fields.
 *   Section A — Required: name, description
 *   Section B — Tools & permissions: tools (chip), disallowedTools (chip), permissionMode (dropdown)
 *   Section C — Execution: model, effort, maxTurns, background, isolation
 *   Section D — Cross-tab: skills (multi-select), mcpServers (multi-select)
 *   Section E — Identity: color, memory
 *   Section F — Boot: initialPrompt (textarea)
 */
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { AgentFile } from '../../api/client'
import { client } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import {
  generateYaml,
  validateYaml,
  MODEL_OPTIONS,
  MEMORY_OPTIONS,
  PERMISSION_MODE_OPTIONS,
  EFFORT_LEVELS,
  AgentSectionHeader,
} from './agent-format'

export interface AgentEditModalProps {
  initial: Partial<AgentFile>
  isNew: boolean
  onClose: () => void
  onSave: (data: Partial<AgentFile>) => Promise<void>
  isSaving: boolean
  saveError: string | null
}

// ─── Chip input (string array) ────────────────────────────────────────────────

function ChipInput({
  values,
  onChange,
  placeholder,
  testidPrefix,
}: {
  values: string[]
  onChange: (v: string[]) => void
  placeholder: string
  testidPrefix: string
}) {
  const [draft, setDraft] = useState('')

  function add() {
    const v = draft.trim()
    if (!v || values.includes(v)) return
    onChange([...values, v])
    setDraft('')
  }

  function remove(v: string) {
    onChange(values.filter((x) => x !== v))
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
      {values.length > 0 && (
        <div
          data-testid={`${testidPrefix}-chips`}
          style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}
        >
          {values.map((v) => (
            <span
              key={v}
              data-testid={`${testidPrefix}-chip-${v}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '2px 7px 2px 8px',
                fontSize: '11px',
                fontFamily: 'var(--font-mono)',
                background: 'var(--bg-3)',
                border: '1px solid var(--border-strong)',
                borderRadius: '999px',
                color: 'var(--ink-1)',
              }}
            >
              {v}
              <button
                aria-label={`Remove ${v}`}
                onClick={() => remove(v)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '0 1px',
                  fontSize: '10px',
                  color: 'var(--ink-3)',
                  lineHeight: 1,
                }}
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: '6px' }}>
        <input
          data-testid={`${testidPrefix}-input`}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
          placeholder={placeholder}
          style={{
            flex: 1,
            padding: '6px 8px',
            fontSize: '12px',
            fontFamily: 'var(--font-mono)',
            background: 'var(--bg-1)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            color: 'var(--ink-0)',
            boxSizing: 'border-box',
          }}
        />
        <button
          data-testid={`${testidPrefix}-add-btn`}
          onClick={add}
          style={{
            padding: '6px 10px',
            fontSize: '11.5px',
            background: 'var(--bg-3)',
            color: 'var(--ink-2)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-2)',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          Add
        </button>
      </div>
    </div>
  )
}

// ─── AgentEditModal ───────────────────────────────────────────────────────────

export function AgentEditModal({
  initial,
  isNew,
  onClose,
  onSave,
  isSaving,
  saveError,
}: AgentEditModalProps) {
  // Section A — Required
  const [name, setName] = useState(initial.name ?? '')
  const [description, setDescription] = useState(initial.description ?? '')
  const [body, setBody] = useState(initial.body ?? '')
  const [descError, setDescError] = useState<string | null>(null)

  // Section B — Tools & permissions
  const [tools, setTools] = useState<string[]>(initial.tools ?? [])
  const [disallowedTools, setDisallowedTools] = useState<string[]>(initial.disallowedTools ?? [])
  const [permissionMode, setPermissionMode] = useState(initial.permissionMode ?? '')

  // Section C — Execution
  const [model, setModel] = useState(initial.model ?? '')
  const [effort, setEffort] = useState<AgentFile['effort'] | ''>(initial.effort ?? '')
  const [maxTurns, setMaxTurns] = useState(initial.maxTurns?.toString() ?? '')
  const [background, setBackground] = useState(initial.background ?? false)
  const [isolation, setIsolation] = useState<AgentFile['isolation'] | ''>(initial.isolation ?? '')

  // Section D — Cross-tab
  const [selectedSkills, setSelectedSkills] = useState<string[]>(initial.skills ?? [])
  const [selectedMcp, setSelectedMcp] = useState<string[]>(initial.mcpServers ?? [])

  // Section E — Identity
  const [color, setColor] = useState(initial.color ?? '')
  const [memory, setMemory] = useState(initial.memory ?? '')

  // Section F — Boot
  const [initialPrompt, setInitialPrompt] = useState(initial.initialPrompt ?? '')

  useEscapeKey(onClose)

  // T61C-5: Load skills for multi-select
  const { data: skillsData, isLoading: skillsLoading } = useQuery({
    queryKey: qk.skills.list(),
    queryFn: async () => (await client.skills.files.list()).data,
  })
  const availableSkills = (skillsData?.items ?? []).map((s) => s.name)

  // T61C-4: Load MCP servers for multi-select
  const { data: mcpData, isLoading: mcpLoading } = useQuery({
    queryKey: qk.mcpServers.list(),
    queryFn: async () => (await client.mcp.servers.list()).data,
  })
  const availableMcp = (mcpData?.items ?? []).map((s) => s.name)

  const formState = useMemo(() => {
    const parsedMaxTurns =
      maxTurns && !isNaN(Number(maxTurns)) && Number(maxTurns) > 0 ? Number(maxTurns) : undefined
    return {
      ...(name ? { name } : {}),
      ...(description ? { description } : {}),
      ...(model ? { model } : {}),
      ...(memory ? { memory } : {}),
      ...(color ? { color } : {}),
      ...(tools.length > 0 ? { tools } : {}),
      ...(disallowedTools.length > 0 ? { disallowedTools } : {}),
      ...(permissionMode
        ? { permissionMode: permissionMode as NonNullable<AgentFile['permissionMode']> }
        : ({} as Record<string, never>)),
      ...(parsedMaxTurns != null ? { maxTurns: parsedMaxTurns } : {}),
      ...(effort
        ? { effort: effort as NonNullable<AgentFile['effort']> }
        : ({} as Record<string, never>)),
      ...(background ? { background: true } : {}),
      ...(isolation && isolation !== 'none'
        ? { isolation: isolation as NonNullable<AgentFile['isolation']> }
        : ({} as Record<string, never>)),
      ...(selectedSkills.length > 0 ? { skills: selectedSkills } : {}),
      ...(selectedMcp.length > 0 ? { mcpServers: selectedMcp } : {}),
      ...(initialPrompt ? { initialPrompt } : {}),
    }
  }, [
    name,
    description,
    model,
    memory,
    color,
    tools,
    disallowedTools,
    permissionMode,
    maxTurns,
    effort,
    background,
    isolation,
    selectedSkills,
    selectedMcp,
    initialPrompt,
  ])

  const yamlPreview = useMemo(() => generateYaml(formState), [formState])
  const yamlError = useMemo(() => validateYaml(formState), [formState])
  const isSaveDisabled = isSaving || yamlError != null

  const handleSave = async () => {
    if (!description.trim()) {
      setDescError('Description is required')
      return
    }
    if (yamlError) return
    setDescError(null)
    await onSave({
      ...formState,
      description: description.trim(),
      ...(body ? { body } : {}),
    })
  }

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '7px 10px',
    fontSize: '13px',
    background: 'var(--bg-1)',
    border: '1px solid var(--border-strong)',
    borderRadius: 'var(--r-2)',
    color: 'var(--ink-0)',
    boxSizing: 'border-box',
  }

  const labelStyle: React.CSSProperties = {
    fontSize: '11.5px',
    fontWeight: 500,
    color: 'var(--ink-2)',
  }

  // Toggle helpers for multi-select
  function toggleSkill(name: string) {
    setSelectedSkills((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name],
    )
  }
  function toggleMcp(name: string) {
    setSelectedMcp((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name],
    )
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isNew ? 'New agent' : `Edit ${initial.name}`}
      data-testid="agent-edit-modal"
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
          width: 'min(92vw, 940px)',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: 'var(--sh-2)',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 18px',
            borderBottom: '1px solid var(--border)',
            flexShrink: 0,
          }}
        >
          <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>
            {isNew ? 'New agent' : `Edit: ${initial.name}`}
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
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 300px',
            flex: 1,
            overflow: 'hidden',
            minHeight: 0,
          }}
        >
          {/* Form */}
          <div
            style={{
              padding: '16px 18px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
            }}
          >
            {/* Banners */}
            {yamlError && (
              <div
                data-testid="yaml-validation-error"
                style={{
                  padding: '8px 10px',
                  background: 'var(--err-soft)',
                  border: '1px solid var(--err)',
                  borderRadius: 'var(--r-2)',
                  fontSize: '12px',
                  color: 'var(--err)',
                }}
              >
                ⚠ YAML invalid: {yamlError}
              </div>
            )}
            {saveError && (
              <div
                style={{
                  padding: '8px 10px',
                  background: 'var(--err-soft)',
                  border: '1px solid var(--err)',
                  borderRadius: 'var(--r-2)',
                  fontSize: '12px',
                  color: 'var(--err)',
                }}
              >
                {saveError}
              </div>
            )}

            {/* ── Section A: Required ─────────────────────────────────── */}
            <AgentSectionHeader title="Required" />

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="agent-name-input" style={labelStyle}>
                Name
              </label>
              <input
                id="agent-name-input"
                data-testid="agent-name-input"
                type="text"
                value={name}
                onChange={(e) => isNew && setName(e.target.value)}
                readOnly={!isNew}
                placeholder="my-agent"
                style={{
                  ...inputStyle,
                  fontFamily: 'var(--font-mono)',
                  opacity: !isNew ? 0.7 : 1,
                  cursor: !isNew ? 'not-allowed' : 'text',
                }}
              />
              {!isNew && (
                <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
                  Name cannot be changed (it identifies the file)
                </span>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="agent-desc" style={labelStyle}>
                Description <span style={{ color: 'var(--err)' }}>*</span>
              </label>
              <textarea
                id="agent-desc"
                data-testid="agent-description"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value)
                  setDescError(null)
                }}
                rows={3}
                style={{
                  ...inputStyle,
                  resize: 'vertical',
                  border: `1px solid ${descError ? 'var(--err)' : 'var(--border-strong)'}`,
                }}
              />
              {descError && (
                <span style={{ fontSize: '11px', color: 'var(--err)' }}>{descError}</span>
              )}
            </div>

            {/* ── Section B: Tools & permissions ────────────────────── */}
            <AgentSectionHeader title="Tools &amp; permissions" />

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={labelStyle}>
                tools{' '}
                <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(allowed tool names)</span>
              </span>
              <ChipInput
                values={tools}
                onChange={setTools}
                placeholder="Bash, Edit, Read…"
                testidPrefix="agent-tools"
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={labelStyle}>
                disallowedTools{' '}
                <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(blocked tools)</span>
              </span>
              <ChipInput
                values={disallowedTools}
                onChange={setDisallowedTools}
                placeholder="WebSearch, Task…"
                testidPrefix="agent-disallowed-tools"
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="agent-perm" style={labelStyle}>
                permissionMode
              </label>
              <select
                id="agent-perm"
                data-testid="agent-permission-mode"
                value={permissionMode}
                onChange={(e) => setPermissionMode(e.target.value)}
                style={{ ...inputStyle, cursor: 'pointer' }}
              >
                {PERMISSION_MODE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            {/* ── Section C: Execution ─────────────────────────────── */}
            <AgentSectionHeader title="Execution" />

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label htmlFor="agent-model" style={labelStyle}>
                  model
                </label>
                <select
                  id="agent-model"
                  data-testid="agent-model"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  style={{ ...inputStyle, cursor: 'pointer' }}
                >
                  {MODEL_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label htmlFor="agent-effort" style={labelStyle}>
                  effort
                </label>
                <select
                  id="agent-effort"
                  data-testid="agent-effort"
                  value={effort}
                  onChange={(e) => setEffort(e.target.value as AgentFile['effort'] | '')}
                  style={{ ...inputStyle, cursor: 'pointer' }}
                >
                  <option value="">— inherit —</option>
                  {EFFORT_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="agent-max-turns" style={labelStyle}>
                maxTurns{' '}
                <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(positive integer)</span>
              </label>
              <input
                id="agent-max-turns"
                data-testid="agent-max-turns"
                type="number"
                min="1"
                value={maxTurns}
                onChange={(e) => setMaxTurns(e.target.value)}
                placeholder="—"
                style={{ ...inputStyle, width: '120px', fontFamily: 'var(--font-mono)' }}
              />
            </div>

            {/* T61C-6: background toggle */}
            <label
              data-testid="agent-background-label"
              style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer' }}
            >
              <input
                data-testid="agent-background"
                type="checkbox"
                checked={background}
                onChange={(e) => setBackground(e.target.checked)}
                style={{ marginTop: '2px' }}
              />
              <div>
                <div style={{ fontSize: '12.5px', fontWeight: 500 }}>background</div>
                <div style={{ fontSize: '11px', color: 'var(--ink-3)', marginTop: '1px' }}>
                  Run agent in background without blocking the main conversation.
                </div>
              </div>
            </label>

            {/* T61C-7: isolation radio */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span style={labelStyle}>
                isolation <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(optional)</span>
              </span>
              <div role="group" aria-label="Isolation mode" style={{ display: 'flex', gap: '6px' }}>
                {(['', 'none', 'worktree'] as const).map((iso) => (
                  <label
                    key={iso || 'default'}
                    data-testid={`isolation-option-${iso || 'default'}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '5px 10px',
                      background: isolation === iso ? 'var(--bg-3)' : 'var(--bg-1)',
                      border: `1px solid ${isolation === iso ? 'var(--accent-line, var(--border-strong))' : 'var(--border)'}`,
                      borderRadius: 'var(--r-2)',
                      cursor: 'pointer',
                      fontSize: '12px',
                    }}
                  >
                    <input
                      type="radio"
                      name="agent-isolation"
                      value={iso}
                      checked={isolation === iso}
                      onChange={() => setIsolation(iso as AgentFile['isolation'] | '')}
                    />
                    {iso === '' ? 'Default' : iso}
                  </label>
                ))}
              </div>
              <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
                worktree = Run agent in an isolated git worktree (changes don't affect working
                tree).
              </span>
            </div>

            {/* ── Section D: Cross-tab integration ─────────────────── */}
            <AgentSectionHeader title="Cross-tab integration" />

            {/* T61C-5: skills multi-select */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span style={labelStyle}>
                skills{' '}
                <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(from /skills)</span>
              </span>
              {skillsLoading ? (
                <div
                  style={{ fontSize: '11.5px', color: 'var(--ink-3)', fontStyle: 'italic' }}
                  data-testid="skills-loading"
                >
                  Loading skills…
                </div>
              ) : availableSkills.length === 0 ? (
                <div
                  data-testid="skills-empty-state"
                  style={{ fontSize: '11.5px', color: 'var(--ink-3)', fontStyle: 'italic' }}
                >
                  No skills found. Visit{' '}
                  <a href="/skills" style={{ color: 'var(--accent)' }}>
                    /skills
                  </a>{' '}
                  to add some.
                </div>
              ) : (
                <div
                  data-testid="agent-skills-multiselect"
                  style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}
                >
                  {availableSkills.map((s) => (
                    <label
                      key={s}
                      data-testid={`skill-toggle-${s}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '3px 8px',
                        fontSize: '11.5px',
                        fontFamily: 'var(--font-mono)',
                        background: selectedSkills.includes(s)
                          ? 'var(--accent-soft)'
                          : 'var(--bg-1)',
                        border: `1px solid ${selectedSkills.includes(s) ? 'var(--accent-line)' : 'var(--border)'}`,
                        borderRadius: '999px',
                        cursor: 'pointer',
                        color: selectedSkills.includes(s) ? 'var(--accent)' : 'var(--ink-2)',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selectedSkills.includes(s)}
                        onChange={() => toggleSkill(s)}
                        style={{ display: 'none' }}
                      />
                      {selectedSkills.includes(s) ? '✓ ' : ''}/{s}
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* T61C-4: mcpServers multi-select */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span style={labelStyle}>
                mcpServers{' '}
                <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(from /mcp)</span>
              </span>
              {mcpLoading ? (
                <div
                  style={{ fontSize: '11.5px', color: 'var(--ink-3)', fontStyle: 'italic' }}
                  data-testid="mcp-loading"
                >
                  Loading MCP servers…
                </div>
              ) : availableMcp.length === 0 ? (
                <div
                  data-testid="mcp-empty-state"
                  style={{ fontSize: '11.5px', color: 'var(--ink-3)', fontStyle: 'italic' }}
                >
                  No MCP servers configured. Visit{' '}
                  <a href="/mcp" style={{ color: 'var(--accent)' }}>
                    /mcp
                  </a>{' '}
                  to add one.
                </div>
              ) : (
                <div
                  data-testid="agent-mcp-multiselect"
                  style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}
                >
                  {availableMcp.map((s) => (
                    <label
                      key={s}
                      data-testid={`mcp-toggle-${s}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '3px 8px',
                        fontSize: '11.5px',
                        fontFamily: 'var(--font-mono)',
                        background: selectedMcp.includes(s) ? 'var(--accent-soft)' : 'var(--bg-1)',
                        border: `1px solid ${selectedMcp.includes(s) ? 'var(--accent-line)' : 'var(--border)'}`,
                        borderRadius: '999px',
                        cursor: 'pointer',
                        color: selectedMcp.includes(s) ? 'var(--accent)' : 'var(--ink-2)',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selectedMcp.includes(s)}
                        onChange={() => toggleMcp(s)}
                        style={{ display: 'none' }}
                      />
                      {selectedMcp.includes(s) ? '✓ ' : ''}
                      {s}
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* ── Section E: Identity ───────────────────────────────── */}
            <AgentSectionHeader title="Identity" />

            <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '10px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label htmlFor="agent-color" style={labelStyle}>
                  color
                </label>
                <input
                  id="agent-color"
                  data-testid="agent-color"
                  type="text"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  placeholder="#ff6b35"
                  style={{ ...inputStyle, fontFamily: 'var(--font-mono)' }}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label htmlFor="agent-memory" style={labelStyle}>
                  memory
                </label>
                <select
                  id="agent-memory"
                  data-testid="agent-memory"
                  value={memory}
                  onChange={(e) => setMemory(e.target.value)}
                  style={{ ...inputStyle, cursor: 'pointer' }}
                >
                  {MEMORY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* ── Section F: Boot ───────────────────────────────────── */}
            <AgentSectionHeader title="Boot" />

            {/* T61C-8: initialPrompt with char count */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <label htmlFor="agent-initial-prompt" style={labelStyle}>
                  initialPrompt{' '}
                  <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(optional)</span>
                </label>
                <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
                  {initialPrompt.length} chars
                </span>
              </div>
              <textarea
                id="agent-initial-prompt"
                data-testid="agent-initial-prompt"
                value={initialPrompt}
                onChange={(e) => setInitialPrompt(e.target.value)}
                rows={4}
                placeholder="System prompt injected when this agent starts…"
                style={{
                  ...inputStyle,
                  fontFamily: 'var(--font-mono)',
                  fontSize: '12px',
                  resize: 'vertical',
                }}
              />
              <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
                Injected as the agent&apos;s initial system context when spawned.
              </span>
            </div>

            {/* Body */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="agent-body" style={labelStyle}>
                Body{' '}
                <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>
                  (markdown, appears after frontmatter)
                </span>
              </label>
              <textarea
                id="agent-body"
                data-testid="agent-body"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={10}
                style={{
                  ...inputStyle,
                  fontFamily: 'var(--font-mono)',
                  fontSize: '12px',
                  resize: 'vertical',
                }}
                placeholder={'# Agent Playbook\n\nDescribe what this agent does...'}
              />
            </div>

            {/* Actions */}
            <div
              style={{
                display: 'flex',
                gap: '8px',
                justifyContent: 'flex-end',
                borderTop: '1px solid var(--border)',
                paddingTop: '12px',
              }}
            >
              <button
                onClick={onClose}
                disabled={isSaving}
                style={{
                  padding: '6px 14px',
                  fontSize: '12px',
                  background: 'transparent',
                  color: 'var(--ink-1)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 'var(--r-2)',
                  cursor: isSaving ? 'not-allowed' : 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                data-testid="agent-save-btn"
                onClick={() => void handleSave()}
                disabled={isSaveDisabled}
                title={yamlError ?? undefined}
                style={{
                  padding: '6px 18px',
                  fontSize: '12px',
                  background: isSaveDisabled ? 'var(--bg-3)' : 'var(--accent)',
                  color: isSaveDisabled ? 'var(--ink-3)' : '#1a0d07',
                  border: `1px solid ${isSaveDisabled ? 'var(--border)' : 'var(--accent-deep)'}`,
                  borderRadius: 'var(--r-2)',
                  cursor: isSaveDisabled ? 'not-allowed' : 'pointer',
                  fontWeight: 600,
                }}
              >
                {isSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>

          {/* YAML preview */}
          <div
            style={{
              borderLeft: '1px solid var(--border)',
              padding: '12px 14px',
              background: 'var(--bg-1)',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              flexShrink: 0,
            }}
          >
            <div
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--ink-2)',
                textTransform: 'uppercase',
                letterSpacing: '.05em',
              }}
            >
              YAML preview
            </div>
            <pre
              data-testid="yaml-preview"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '11.5px',
                color: 'var(--ink-1)',
                background: 'var(--bg-0)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--r-2)',
                padding: '10px 12px',
                overflowX: 'auto',
                whiteSpace: 'pre',
                margin: 0,
              }}
            >
              {yamlPreview}
            </pre>
            <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
              Updates live as you edit fields above
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
