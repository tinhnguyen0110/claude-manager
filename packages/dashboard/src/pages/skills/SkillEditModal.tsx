/**
 * SkillEditModal — edit/create skill modal (Sprint 58 T58-2 extraction).
 *
 * Sprint 58 T58-7: YAML validation — red banner + Save disabled when invalid.
 * Sprint 61B T61B-2: All 12 new spec fields in 5 sections.
 *   Section A — Required: name, description
 *   Section B — Invocation control: disable-model-invocation, user-invocable
 *   Section C — When to invoke: when_to_use, argument-hint, arguments, paths
 *   Section D — Tools & permissions: allowed-tools
 *   Section E — Execution: model, effort, shell, context, agent
 */
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { SkillFile } from '../../api/client'
import { client } from '../../api/client'
import { qk } from '../../lib/queryClient'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import {
  generateSkillYaml,
  validateSkillYaml,
  SlashCommandPreview,
  SectionHeader,
  EFFORT_LEVELS,
} from './skill-format'

export interface SkillEditModalProps {
  initial: Partial<SkillFile>
  isNew: boolean
  onClose: () => void
  onSave: (data: Partial<SkillFile>) => Promise<void>
  isSaving: boolean
  saveError: string | null
}

// ─── Small chip multi-input for string arrays ─────────────────────────────────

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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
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
      <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
        Press Enter or &ldquo;Add&rdquo; to add.
      </span>
    </div>
  )
}

// ─── SkillEditModal ───────────────────────────────────────────────────────────

export function SkillEditModal({
  initial,
  isNew,
  onClose,
  onSave,
  isSaving,
  saveError,
}: SkillEditModalProps) {
  // Section A — Required
  const [name, setName] = useState(initial.name ?? '')
  const [description, setDescription] = useState(initial.description ?? '')
  const [body, setBody] = useState(initial.body ?? '')
  const [descError, setDescError] = useState<string | null>(null)

  // Section B — Invocation control
  const [disableModelInvocation, setDisableModelInvocation] = useState(
    initial['disable-model-invocation'] ?? false,
  )
  const [userInvocable, setUserInvocable] = useState(initial['user-invocable'] ?? true)

  // Section C — When to invoke
  const [whenToUse, setWhenToUse] = useState(initial['when_to_use'] ?? '')
  const [argumentHint, setArgumentHint] = useState(initial['argument-hint'] ?? '')
  const [argumentsDef, setArgumentsDef] = useState(initial.arguments ?? '')
  const [paths, setPaths] = useState<string[]>(initial.paths ?? [])

  // Section D — Tools & permissions
  const [allowedTools, setAllowedTools] = useState<string[]>(initial['allowed-tools'] ?? [])

  // Section E — Execution
  const [model, setModel] = useState(initial.model ?? '')
  const [effort, setEffort] = useState<SkillFile['effort'] | ''>(initial.effort ?? '')
  const [shell, setShell] = useState(initial.shell ?? '')
  const [context, setContext] = useState<SkillFile['context'] | ''>(initial.context ?? '')
  const [agent, setAgent] = useState(initial.agent ?? '')

  useEscapeKey(onClose)

  // T61B-11: Load agents for dropdown (only when context=fork)
  const { data: agentsData } = useQuery({
    queryKey: qk.agents.list(),
    queryFn: async () => (await client.agents.files.list()).data,
    enabled: context === 'fork',
  })
  const agentNames: string[] = (agentsData?.items ?? []).map((a) => a.name)

  const formState = useMemo(
    () => ({
      ...(name ? { name } : {}),
      ...(description ? { description } : {}),
      ...(whenToUse ? { when_to_use: whenToUse } : {}),
      ...(argumentHint ? { 'argument-hint': argumentHint } : {}),
      ...(argumentsDef ? { arguments: argumentsDef } : {}),
      ...(disableModelInvocation ? { 'disable-model-invocation': true } : {}),
      ...(!userInvocable ? { 'user-invocable': false } : {}),
      ...(allowedTools.length > 0 ? { 'allowed-tools': allowedTools } : {}),
      ...(model ? { model } : {}),
      ...(effort
        ? { effort: effort as NonNullable<SkillFile['effort']> }
        : ({} as Record<string, never>)),
      ...(context
        ? { context: context as NonNullable<SkillFile['context']> }
        : ({} as Record<string, never>)),
      ...(agent ? { agent } : {}),
      ...(paths.length > 0 ? { paths } : {}),
      ...(shell ? { shell } : {}),
    }),
    [
      name,
      description,
      whenToUse,
      argumentHint,
      argumentsDef,
      disableModelInvocation,
      userInvocable,
      allowedTools,
      model,
      effort,
      context,
      agent,
      paths,
      shell,
    ],
  )

  const yamlPreview = useMemo(() => generateSkillYaml(formState), [formState])
  const yamlError = useMemo(() => validateSkillYaml(formState), [formState])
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isNew ? 'New skill' : `Edit ${initial.name}`}
      data-testid="skill-edit-modal"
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
          width: 'min(92vw, 920px)',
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
            {isNew ? 'New skill' : `Edit: ${initial.name}`}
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

            {/* ── Section A: Required ─────────────────────────────────────── */}
            <SectionHeader title="Required" />

            {/* Name */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="skill-name-input" style={labelStyle}>
                Name
              </label>
              <input
                id="skill-name-input"
                data-testid="skill-name-input"
                type="text"
                value={name}
                onChange={(e) => isNew && setName(e.target.value)}
                readOnly={!isNew}
                placeholder="my-skill"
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

            {/* Slash command preview */}
            <SlashCommandPreview name={isNew ? name : (initial.name ?? '')} />

            {/* Description */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="skill-desc" style={labelStyle}>
                Description <span style={{ color: 'var(--err)' }}>*</span>
                <span style={{ color: 'var(--ink-3)', fontWeight: 400, marginLeft: '6px' }}>
                  — multiline supported
                </span>
              </label>
              <textarea
                id="skill-desc"
                data-testid="skill-description"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value)
                  setDescError(null)
                }}
                rows={3}
                style={{
                  ...inputStyle,
                  resize: 'vertical',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '12px',
                  border: `1px solid ${descError ? 'var(--err)' : 'var(--border-strong)'}`,
                }}
              />
              {descError && (
                <span style={{ fontSize: '11px', color: 'var(--err)' }}>{descError}</span>
              )}
            </div>

            {/* ── Section B: Invocation control ──────────────────────────── */}
            <SectionHeader title="Invocation control" />

            <label
              data-testid="disable-model-invocation-label"
              style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer' }}
            >
              <input
                data-testid="disable-model-invocation"
                type="checkbox"
                checked={disableModelInvocation}
                onChange={(e) => setDisableModelInvocation(e.target.checked)}
                style={{ marginTop: '2px' }}
              />
              <div>
                <div style={{ fontSize: '12.5px', fontWeight: 500 }}>disable-model-invocation</div>
                <div style={{ fontSize: '11px', color: 'var(--ink-3)', marginTop: '1px' }}>
                  When checked, Claude won&apos;t re-invoke the model — runs the skill mechanically
                  (Manual mode). Default: unchecked (Auto mode).
                </div>
              </div>
            </label>

            <label
              data-testid="user-invocable-label"
              style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer' }}
            >
              <input
                data-testid="user-invocable"
                type="checkbox"
                checked={userInvocable}
                onChange={(e) => setUserInvocable(e.target.checked)}
                style={{ marginTop: '2px' }}
              />
              <div>
                <div style={{ fontSize: '12.5px', fontWeight: 500 }}>user-invocable</div>
                <div style={{ fontSize: '11px', color: 'var(--ink-3)', marginTop: '1px' }}>
                  When unchecked, skill is hidden from /command autocomplete (only Claude can invoke
                  it). Default: checked (visible).
                </div>
              </div>
            </label>

            {/* ── Section C: When to invoke ────────────────────────────── */}
            <SectionHeader title="When to invoke" />

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="skill-when-to-use" style={labelStyle}>
                when_to_use{' '}
                <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(optional)</span>
              </label>
              <textarea
                id="skill-when-to-use"
                data-testid="skill-when-to-use"
                value={whenToUse}
                onChange={(e) => setWhenToUse(e.target.value)}
                rows={3}
                placeholder="Describe the context or trigger condition for this skill…"
                style={{
                  ...inputStyle,
                  resize: 'vertical',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '12px',
                }}
              />
              <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
                Guidance for Claude on when to auto-invoke this skill.
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="skill-argument-hint" style={labelStyle}>
                argument-hint{' '}
                <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(optional)</span>
              </label>
              <input
                id="skill-argument-hint"
                data-testid="skill-argument-hint"
                type="text"
                value={argumentHint}
                onChange={(e) => setArgumentHint(e.target.value)}
                placeholder="<target-file> <description>"
                style={{ ...inputStyle, fontFamily: 'var(--font-mono)' }}
              />
              <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
                Shown in autocomplete after /skill-name — e.g. &ldquo;&lt;filename&gt;&rdquo;.
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="skill-arguments" style={labelStyle}>
                arguments <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(optional)</span>
              </label>
              <input
                id="skill-arguments"
                data-testid="skill-arguments"
                type="text"
                value={argumentsDef}
                onChange={(e) => setArgumentsDef(e.target.value)}
                placeholder="positional argument definition"
                style={{ ...inputStyle, fontFamily: 'var(--font-mono)' }}
              />
            </div>

            {/* T61B-9: paths glob pattern chip input */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={labelStyle}>
                paths{' '}
                <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>
                  (glob patterns, optional)
                </span>
              </span>
              <ChipInput
                values={paths}
                onChange={setPaths}
                placeholder="**/*.ts"
                testidPrefix="skill-paths"
              />
            </div>

            {/* ── Section D: Tools & permissions ──────────────────────── */}
            <SectionHeader title="Tools &amp; permissions" />

            {/* T61B-8: allowed-tools chip multi-input */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={labelStyle}>
                allowed-tools{' '}
                <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>
                  (restrict tool access, optional)
                </span>
              </span>
              <ChipInput
                values={allowedTools}
                onChange={setAllowedTools}
                placeholder="Bash, Edit, Read…"
                testidPrefix="skill-allowed-tools"
              />
            </div>

            {/* ── Section E: Execution ─────────────────────────────────── */}
            <SectionHeader title="Execution" />

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="skill-model" style={labelStyle}>
                model <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(optional)</span>
              </label>
              <input
                id="skill-model"
                data-testid="skill-model"
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="claude-opus-4-5"
                style={{ ...inputStyle, fontFamily: 'var(--font-mono)' }}
              />
            </div>

            {/* T61B-10: effort dropdown */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="skill-effort" style={labelStyle}>
                effort <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(optional)</span>
              </label>
              <select
                id="skill-effort"
                data-testid="skill-effort"
                value={effort}
                onChange={(e) => setEffort(e.target.value as SkillFile['effort'] | '')}
                style={{
                  ...inputStyle,
                  cursor: 'pointer',
                }}
              >
                <option value="">— inherit default —</option>
                {EFFORT_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="skill-shell" style={labelStyle}>
                shell <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(optional)</span>
              </label>
              <input
                id="skill-shell"
                data-testid="skill-shell"
                type="text"
                value={shell}
                onChange={(e) => setShell(e.target.value)}
                placeholder="bash"
                style={{ ...inputStyle, fontFamily: 'var(--font-mono)' }}
              />
            </div>

            {/* T61B-11: context radio + agent dropdown */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span style={labelStyle}>
                context <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>(optional)</span>
              </span>
              <div role="group" aria-label="Context mode" style={{ display: 'flex', gap: '6px' }}>
                {(['', 'inline', 'fork'] as const).map((c) => (
                  <label
                    key={c || 'default'}
                    data-testid={`context-option-${c || 'default'}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '5px 10px',
                      background: context === c ? 'var(--bg-3)' : 'var(--bg-1)',
                      border: `1px solid ${context === c ? 'var(--accent-line, var(--border-strong))' : 'var(--border)'}`,
                      borderRadius: 'var(--r-2)',
                      cursor: 'pointer',
                      fontSize: '12px',
                    }}
                  >
                    <input
                      type="radio"
                      name="skill-context"
                      value={c}
                      checked={context === c}
                      onChange={() => setContext(c as SkillFile['context'] | '')}
                    />
                    {c === '' ? 'Default' : c}
                  </label>
                ))}
              </div>
              <span style={{ fontSize: '10.5px', color: 'var(--ink-3)' }}>
                inline = runs in current context; fork = spawns a subagent.
              </span>
            </div>

            {/* Agent dropdown — only when context=fork */}
            {context === 'fork' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label htmlFor="skill-agent" style={labelStyle}>
                  agent{' '}
                  <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>
                    (subagent to use when forked)
                  </span>
                </label>
                <select
                  id="skill-agent"
                  data-testid="skill-agent"
                  value={agent}
                  onChange={(e) => setAgent(e.target.value)}
                  style={{ ...inputStyle, cursor: 'pointer' }}
                >
                  <option value="">— none —</option>
                  {agentNames.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Supporting files (read-only) */}
            {!isNew && (initial.supportingFiles ?? []).length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={labelStyle}>
                  Supporting files{' '}
                  <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>
                    (read-only — editing in Sprint 20B)
                  </span>
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                  {(initial.supportingFiles ?? []).map((f) => (
                    <span
                      key={f}
                      style={{
                        padding: '2px 8px',
                        fontSize: '10.5px',
                        fontFamily: 'var(--font-mono)',
                        background: 'var(--bg-3)',
                        border: '1px solid var(--border)',
                        borderRadius: '999px',
                        color: 'var(--ink-2)',
                      }}
                    >
                      {f}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Body */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label htmlFor="skill-body" style={labelStyle}>
                Body{' '}
                <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>
                  (markdown — skill protocol / instructions)
                </span>
              </label>
              <textarea
                id="skill-body"
                data-testid="skill-body"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={10}
                style={{
                  ...inputStyle,
                  fontFamily: 'var(--font-mono)',
                  fontSize: '12px',
                  resize: 'vertical',
                }}
                placeholder={'# Skill Protocol\n\nWhen invoked, Claude will...'}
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
                data-testid="skill-save-btn"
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
