/**
 * Sprint 61B tests — Skills spec compliance.
 * T61B-1: generateSkillYaml emits all 12 new fields
 * T61B-2: SkillEditModal has 5 sections with all new fields
 * T61B-3: SkillCard shows Auto/Manual + Hidden badges
 * T61B-6: SkillCard shows +N files indicator
 * T61B-8: allowed-tools chip multi-input
 * T61B-9: paths glob chip input
 * T61B-10: effort dropdown options
 * T61B-11: context radio + agent dropdown (context=fork)
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { SkillFile } from '../../api/client'
import { generateSkillYaml, validateSkillYaml } from './skill-format'
import { SkillCard } from './SkillCard'
import { SkillEditModal } from './SkillEditModal'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
}

function Wrapper({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={makeQC()}>{children}</QueryClientProvider>
}

function makeSkill(partial?: Partial<SkillFile>): SkillFile {
  return {
    name: 'test-skill',
    description: 'A test skill',
    scope: 'user',
    supportingFiles: [],
    ...partial,
  }
}

function renderModal(initial: Partial<SkillFile> = {}, isNew = false) {
  const onSave = vi.fn().mockResolvedValue(undefined)
  const onClose = vi.fn()
  render(
    <Wrapper>
      <SkillEditModal
        initial={initial}
        isNew={isNew}
        onClose={onClose}
        onSave={onSave}
        isSaving={false}
        saveError={null}
      />
    </Wrapper>,
  )
  return { onSave, onClose }
}

// ─── T61B-1: generateSkillYaml ────────────────────────────────────────────────

describe('generateSkillYaml — T61B-1', () => {
  it('backward compat: emits only name + description for old 2-field skill', () => {
    const yaml = generateSkillYaml({ name: 'my-skill', description: 'A skill' })
    expect(yaml).toContain('name: my-skill')
    expect(yaml).toContain('description: "A skill"')
    expect(yaml).not.toContain('effort')
    expect(yaml).not.toContain('context')
    expect(yaml).not.toContain('allowed-tools')
  })

  it('emits disable-model-invocation: true when set', () => {
    const yaml = generateSkillYaml({
      name: 'x',
      description: 'd',
      'disable-model-invocation': true,
    })
    expect(yaml).toContain('disable-model-invocation: true')
  })

  it('omits disable-model-invocation when false (default)', () => {
    const yaml = generateSkillYaml({
      name: 'x',
      description: 'd',
      'disable-model-invocation': false,
    })
    expect(yaml).not.toContain('disable-model-invocation')
  })

  it('emits user-invocable: false when set to false', () => {
    const yaml = generateSkillYaml({ name: 'x', description: 'd', 'user-invocable': false })
    expect(yaml).toContain('user-invocable: false')
  })

  it('omits user-invocable when true (default)', () => {
    const yaml = generateSkillYaml({ name: 'x', description: 'd', 'user-invocable': true })
    expect(yaml).not.toContain('user-invocable')
  })

  it('emits allowed-tools as YAML list', () => {
    const yaml = generateSkillYaml({
      name: 'x',
      description: 'd',
      'allowed-tools': ['Bash', 'Edit'],
    })
    expect(yaml).toContain('allowed-tools:')
    expect(yaml).toContain('  - Bash')
    expect(yaml).toContain('  - Edit')
  })

  it('emits effort, model, context, agent when set', () => {
    const yaml = generateSkillYaml({
      name: 'x',
      description: 'd',
      effort: 'high',
      model: 'claude-opus-4-5',
      context: 'fork',
      agent: 'my-agent',
    })
    expect(yaml).toContain('effort: high')
    expect(yaml).toContain('model: claude-opus-4-5')
    expect(yaml).toContain('context: fork')
    expect(yaml).toContain('agent: my-agent')
  })

  it('emits paths as YAML list', () => {
    const yaml = generateSkillYaml({ name: 'x', description: 'd', paths: ['**/*.ts', 'src/**'] })
    expect(yaml).toContain('paths:')
    expect(yaml).toContain('  - **/*.ts')
  })

  it('emits when_to_use as block scalar when multiline', () => {
    const yaml = generateSkillYaml({
      name: 'x',
      description: 'd',
      when_to_use: 'line1\nline2',
    })
    expect(yaml).toContain('when_to_use: |')
    expect(yaml).toContain('  line1')
  })

  it('emits argument-hint when set', () => {
    const yaml = generateSkillYaml({ name: 'x', description: 'd', 'argument-hint': '<file>' })
    expect(yaml).toContain('argument-hint: "<file>"')
  })
})

// ─── T61B-1: validateSkillYaml ────────────────────────────────────────────────

describe('validateSkillYaml — T61B-1', () => {
  it('validates OK for clean data', () => {
    expect(
      validateSkillYaml({ name: 'my-skill', description: 'desc', when_to_use: 'use it' }),
    ).toBeNull()
  })

  it('catches tab in when_to_use', () => {
    expect(validateSkillYaml({ name: 'x', description: 'd', when_to_use: 'line\ttab' })).toMatch(
      /tab/,
    )
  })
})

// ─── T61B-3: SkillCard badges ─────────────────────────────────────────────────

describe('SkillCard — T61B-3: invoke mode + visibility badges', () => {
  const noop = () => {}

  it('shows "Auto" badge when disable-model-invocation is false/unset', () => {
    render(<SkillCard skill={makeSkill()} onEdit={noop} onDelete={noop} onClone={noop} />)
    expect(screen.getByTestId('skill-invoke-mode')).toHaveTextContent('Auto')
  })

  it('shows "Manual" badge when disable-model-invocation is true', () => {
    render(
      <SkillCard
        skill={makeSkill({ 'disable-model-invocation': true })}
        onEdit={noop}
        onDelete={noop}
        onClone={noop}
      />,
    )
    expect(screen.getByTestId('skill-invoke-mode')).toHaveTextContent('Manual')
  })

  it('does NOT show Hidden badge when user-invocable is unset/true', () => {
    render(<SkillCard skill={makeSkill()} onEdit={noop} onDelete={noop} onClone={noop} />)
    expect(screen.queryByTestId('skill-visibility')).not.toBeInTheDocument()
  })

  it('shows Hidden badge when user-invocable is false', () => {
    render(
      <SkillCard
        skill={makeSkill({ 'user-invocable': false })}
        onEdit={noop}
        onDelete={noop}
        onClone={noop}
      />,
    )
    expect(screen.getByTestId('skill-visibility')).toHaveTextContent('Hidden')
  })
})

// ─── T61B-6: SkillCard multi-file indicator ───────────────────────────────────

describe('SkillCard — T61B-6: multi-file indicator', () => {
  const noop = () => {}

  it('shows +N files when supportingFiles present', () => {
    render(
      <SkillCard
        skill={makeSkill({ supportingFiles: ['ref.md', 'script.sh'] })}
        onEdit={noop}
        onDelete={noop}
        onClone={noop}
      />,
    )
    expect(screen.getByTestId('skill-file-count')).toHaveTextContent('+2 files')
  })

  it('hides file count when no supporting files', () => {
    render(<SkillCard skill={makeSkill()} onEdit={noop} onDelete={noop} onClone={noop} />)
    expect(screen.queryByTestId('skill-file-count')).not.toBeInTheDocument()
  })
})

// ─── T61B-2: SkillEditModal — sections ───────────────────────────────────────

describe('SkillEditModal — T61B-2: 5 sections with all new fields', () => {
  it('renders modal with all section headers', () => {
    renderModal({}, true)
    expect(screen.getByText(/Required/i)).toBeInTheDocument()
    expect(screen.getByText(/Invocation control/i)).toBeInTheDocument()
    expect(screen.getByText(/When to invoke/i)).toBeInTheDocument()
    expect(screen.getByText(/Tools & permissions/i)).toBeInTheDocument()
    expect(screen.getByText(/Execution/i)).toBeInTheDocument()
  })

  it('renders disable-model-invocation checkbox', () => {
    renderModal({}, true)
    expect(screen.getByTestId('disable-model-invocation')).toBeInTheDocument()
  })

  it('renders user-invocable checkbox (checked by default)', () => {
    renderModal({}, true)
    const cb = screen.getByTestId('user-invocable') as HTMLInputElement
    expect(cb.checked).toBe(true)
  })

  it('renders when_to_use textarea', () => {
    renderModal({}, true)
    expect(screen.getByTestId('skill-when-to-use')).toBeInTheDocument()
  })

  it('renders argument-hint input', () => {
    renderModal({}, true)
    expect(screen.getByTestId('skill-argument-hint')).toBeInTheDocument()
  })

  it('renders arguments input', () => {
    renderModal({}, true)
    expect(screen.getByTestId('skill-arguments')).toBeInTheDocument()
  })

  it('renders skill-model input', () => {
    renderModal({}, true)
    expect(screen.getByTestId('skill-model')).toBeInTheDocument()
  })

  it('T61B-10: renders effort dropdown with all 5 options', () => {
    renderModal({}, true)
    const sel = screen.getByTestId('skill-effort') as HTMLSelectElement
    expect(sel).toBeInTheDocument()
    const options = [...sel.options].map((o) => o.value).filter(Boolean)
    expect(options).toEqual(['low', 'medium', 'high', 'xhigh', 'max'])
  })

  it('renders shell input', () => {
    renderModal({}, true)
    expect(screen.getByTestId('skill-shell')).toBeInTheDocument()
  })

  it('T61B-11: renders context radio options', () => {
    renderModal({}, true)
    expect(screen.getByTestId('context-option-default')).toBeInTheDocument()
    expect(screen.getByTestId('context-option-inline')).toBeInTheDocument()
    expect(screen.getByTestId('context-option-fork')).toBeInTheDocument()
  })

  it('T61B-11: agent dropdown hidden when context != fork', () => {
    renderModal({}, true)
    expect(screen.queryByTestId('skill-agent')).not.toBeInTheDocument()
  })
})

// ─── T61B-8: allowed-tools chip input ────────────────────────────────────────

describe('SkillEditModal — T61B-8: allowed-tools chip input', () => {
  it('renders chip input for allowed-tools', () => {
    renderModal({}, true)
    expect(screen.getByTestId('skill-allowed-tools-input')).toBeInTheDocument()
  })

  it('adds a tool chip on Add click', async () => {
    renderModal({}, true)
    fireEvent.change(screen.getByTestId('skill-allowed-tools-input'), {
      target: { value: 'Bash' },
    })
    await userEvent.click(screen.getByTestId('skill-allowed-tools-add-btn'))
    expect(screen.getByTestId('skill-allowed-tools-chip-Bash')).toBeInTheDocument()
  })
})

// ─── T61B-9: paths chip input ─────────────────────────────────────────────────

describe('SkillEditModal — T61B-9: paths chip input', () => {
  it('renders chip input for paths', () => {
    renderModal({}, true)
    expect(screen.getByTestId('skill-paths-input')).toBeInTheDocument()
  })

  it('adds a path chip on Enter', async () => {
    renderModal({}, true)
    const input = screen.getByTestId('skill-paths-input')
    fireEvent.change(input, { target: { value: '**/*.ts' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByTestId('skill-paths-chip-**/*.ts')).toBeInTheDocument()
  })
})

// ─── T61B-2: YAML preview updates ────────────────────────────────────────────

describe('SkillEditModal — YAML preview reflects new fields', () => {
  it('YAML preview updates when disable-model-invocation checked', async () => {
    renderModal({ name: 'test-skill', description: 'desc' }, false)
    const preview = screen.getByTestId('yaml-preview')
    expect(preview.textContent).not.toContain('disable-model-invocation')
    await userEvent.click(screen.getByTestId('disable-model-invocation'))
    expect(screen.getByTestId('yaml-preview').textContent).toContain(
      'disable-model-invocation: true',
    )
  })
})
