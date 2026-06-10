/**
 * skill-format.tsx — constants + helpers for SkillManager (Sprint 58 T58-2 extraction).
 * Sprint 61B T61B-1: generateSkillYaml emits all 12 new spec fields when present.
 */
import type { SkillFile } from '../../api/client'

export type EffortLevel = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export type ContextMode = 'inline' | 'fork'

export const EFFORT_LEVELS: EffortLevel[] = ['low', 'medium', 'high', 'xhigh', 'max']

/**
 * Generate YAML frontmatter for a skill.
 * Key delta vs agent: multiline descriptions use `|` block scalar.
 * Sprint 61B: emits all spec fields when present; backward-compat for old 2-field skills.
 */
export function generateSkillYaml(data: Partial<SkillFile>): string {
  const lines = ['---']

  if (data.name) lines.push(`name: ${data.name}`)

  if (data.description) {
    if (data.description.includes('\n')) {
      lines.push('description: |')
      data.description.split('\n').forEach((l) => lines.push(`  ${l}`))
    } else {
      lines.push(`description: "${data.description.replace(/"/g, '\\"')}"`)
    }
  }

  // Sprint 61B spec fields
  if (data['when_to_use']) {
    if (data['when_to_use'].includes('\n')) {
      lines.push('when_to_use: |')
      data['when_to_use'].split('\n').forEach((l) => lines.push(`  ${l}`))
    } else {
      lines.push(`when_to_use: "${data['when_to_use'].replace(/"/g, '\\"')}"`)
    }
  }

  if (data['argument-hint']) {
    lines.push(`argument-hint: "${data['argument-hint'].replace(/"/g, '\\"')}"`)
  }

  if (data.arguments) {
    lines.push(`arguments: "${data.arguments.replace(/"/g, '\\"')}"`)
  }

  if (data['disable-model-invocation'] === true) {
    lines.push('disable-model-invocation: true')
  }

  if (data['user-invocable'] === false) {
    lines.push('user-invocable: false')
  }

  if (data['allowed-tools'] && data['allowed-tools'].length > 0) {
    lines.push('allowed-tools:')
    data['allowed-tools'].forEach((t) => lines.push(`  - ${t}`))
  }

  if (data.model) lines.push(`model: ${data.model}`)
  if (data.effort) lines.push(`effort: ${data.effort}`)
  if (data.context) lines.push(`context: ${data.context}`)
  if (data.agent) lines.push(`agent: ${data.agent}`)

  if (data.paths && data.paths.length > 0) {
    lines.push('paths:')
    data.paths.forEach((p) => lines.push(`  - ${p}`))
  }

  if (data.shell) lines.push(`shell: ${data.shell}`)

  lines.push('---')
  return lines.join('\n')
}

/**
 * Minimal YAML sanity check on skill frontmatter.
 * Returns error string if invalid, null if ok.
 * Full validation lives BE-side on save.
 *
 * Note: Unlike agents, Skills allow multiline descriptions (block scalar `|`).
 * Only flag truly problematic input: tab chars that break YAML indentation.
 */
export function validateSkillYaml(data: Partial<SkillFile>): string | null {
  // Tab characters break YAML indentation
  if (data.description && data.description.includes('\t')) {
    return 'Description contains tab characters — use spaces for indentation'
  }
  // Name with special chars breaks filename mapping
  if (data.name && /[<>:"/\\|?*\s]/.test(data.name)) {
    return 'Name contains invalid characters (no spaces or special chars)'
  }
  // when_to_use tab check
  if (data['when_to_use'] && data['when_to_use'].includes('\t')) {
    return 'when_to_use contains tab characters — use spaces'
  }
  return null
}

/** Slash command preview pill */
export function SlashCommandPreview({ name }: { name: string }): React.ReactElement | null {
  if (!name.trim()) return null
  return (
    <div
      data-testid="slash-command-preview"
      style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}
    >
      <span style={{ fontSize: '11px', color: 'var(--ink-3)', fontWeight: 500 }}>
        Slash command
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <code
          style={{
            padding: '3px 8px',
            fontSize: '13px',
            fontFamily: 'var(--font-mono)',
            background: 'var(--accent-soft)',
            border: '1px solid var(--accent-line)',
            borderRadius: 'var(--r-2)',
            color: 'var(--accent)',
            fontWeight: 600,
          }}
        >
          /{name.trim()}
        </code>
        <span style={{ fontSize: '11.5px', color: 'var(--ink-3)' }}>
          Activates when you type this in Claude Code
        </span>
      </div>
    </div>
  )
}

/** Section header component for modal sections */
export function SectionHeader({ title }: { title: string }): React.ReactElement {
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
