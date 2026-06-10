/**
 * agent-format.ts — constants, helpers for AgentManager (Sprint 57 T57-2 extraction).
 * Sprint 61C T61C-1: generateYaml emits all 10 new spec fields; new constants.
 */
import type { AgentFile } from '../../api/client'

export const PROTECTED_AGENTS = new Set(['architect'])

export const MODEL_OPTIONS = [
  { value: '', label: 'Default' },
  { value: 'claude-opus-4-7', label: 'Claude Opus 4.7' },
  { value: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6' },
  { value: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5' },
]

export const MEMORY_OPTIONS = [
  { value: '', label: 'Default' },
  { value: 'project', label: 'Project' },
  { value: 'session', label: 'Session' },
  { value: 'none', label: 'None' },
]

export const PERMISSION_MODE_OPTIONS = [
  { value: '', label: '— default —' },
  { value: 'default', label: 'default' },
  { value: 'acceptEdits', label: 'acceptEdits' },
  { value: 'auto', label: 'auto' },
  { value: 'dontAsk', label: 'dontAsk' },
  { value: 'bypassPermissions', label: 'bypassPermissions' },
  { value: 'plan', label: 'plan' },
]

export const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
export type AgentEffort = (typeof EFFORT_LEVELS)[number]

/**
 * Generate YAML frontmatter from agent form fields.
 * Sprint 61C: emits all new spec fields; backward-compat for old 6-field agents.
 */
export function generateYaml(form: Partial<AgentFile>): string {
  const lines = ['---']
  if (form.name) lines.push(`name: ${form.name}`)
  if (form.description) lines.push(`description: "${form.description.replace(/"/g, '\\"')}"`)
  if (form.model) lines.push(`model: ${form.model}`)
  if (form.memory) lines.push(`memory: ${form.memory}`)
  if (form.color) lines.push(`color: "${form.color}"`)

  if (form.tools && form.tools.length > 0) {
    lines.push('tools:')
    form.tools.forEach((t) => lines.push(`  - ${t.trim()}`))
  }

  if (form.disallowedTools && form.disallowedTools.length > 0) {
    lines.push('disallowedTools:')
    form.disallowedTools.forEach((t) => lines.push(`  - ${t.trim()}`))
  }

  if (form.permissionMode) lines.push(`permissionMode: ${form.permissionMode}`)
  if (form.maxTurns != null) lines.push(`maxTurns: ${form.maxTurns}`)

  // Sprint 61C new fields
  if (form.effort) lines.push(`effort: ${form.effort}`)
  if (form.background === true) lines.push('background: true')
  if (form.isolation && form.isolation !== 'none') lines.push(`isolation: ${form.isolation}`)

  if (form.skills && form.skills.length > 0) {
    lines.push('skills:')
    form.skills.forEach((s) => lines.push(`  - ${s}`))
  }

  if (form.mcpServers && form.mcpServers.length > 0) {
    lines.push('mcpServers:')
    form.mcpServers.forEach((s) => lines.push(`  - ${s}`))
  }

  if (form.initialPrompt) {
    if (form.initialPrompt.includes('\n')) {
      lines.push('initialPrompt: |')
      form.initialPrompt.split('\n').forEach((l) => lines.push(`  ${l}`))
    } else {
      lines.push(`initialPrompt: "${form.initialPrompt.replace(/"/g, '\\"')}"`)
    }
  }

  lines.push('---')
  return lines.join('\n')
}

/**
 * Minimal YAML sanity check on generated frontmatter.
 * Returns an error string if likely-invalid, null if ok.
 * Full validation happens BE-side on save.
 */
export function validateYaml(form: Partial<AgentFile>): string | null {
  // Multi-line description breaks YAML (unescaped newline)
  if (form.description && form.description.includes('\n')) {
    return 'Description must be single-line (remove line breaks)'
  }
  // Color with unescaped quote chars can corrupt YAML
  if (form.color && /["'`]/.test(form.color.replace(/^#/, ''))) {
    return 'Color value contains invalid characters'
  }
  // maxTurns must be a positive integer
  if (form.maxTurns != null && (form.maxTurns < 1 || !Number.isInteger(form.maxTurns))) {
    return 'maxTurns must be a positive integer'
  }
  // permissionMode must be a valid enum value
  const validModes = new Set([
    '',
    'default',
    'acceptEdits',
    'auto',
    'dontAsk',
    'bypassPermissions',
    'plan',
  ])
  if (form.permissionMode && !validModes.has(form.permissionMode)) {
    return `permissionMode "${form.permissionMode}" is not a valid value`
  }
  return null
}

/** Color dot for agent card/modal */
export function ColorDot({ color }: { color?: string }): React.ReactElement | null {
  if (!color) return null
  return (
    <span
      style={{
        display: 'inline-block',
        width: '10px',
        height: '10px',
        borderRadius: '50%',
        background: color,
        flexShrink: 0,
        border: '1px solid rgba(255,255,255,0.2)',
      }}
    />
  )
}

/** Section header reused across modal sections */
export function AgentSectionHeader({ title }: { title: string }): React.ReactElement {
  return (
    <div
      style={{
        fontSize: '10.5px',
        fontWeight: 700,
        color: 'var(--ink-3)',
        textTransform: 'uppercase',
        letterSpacing: '.07em',
        paddingBottom: '6px',
        borderBottom: '1px solid var(--border)',
        marginTop: '4px',
      }}
    >
      {title}
    </div>
  )
}
