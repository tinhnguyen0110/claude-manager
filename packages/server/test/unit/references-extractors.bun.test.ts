/** Sprint 35 T35-6 — Reference extractors tests */

import { describe, expect, it } from 'bun:test'
import {
  extractAgentRefs,
  extractSkillRefs,
  extractMcpRefs,
  extractPluginRefs,
  extractStatusLineRefs,
  extractRuleRefs,
} from '../../src/references/extractors.js'

describe('extractAgentRefs', () => {
  it('tools with hyphens → uses-skill refs', () => {
    const refs = extractAgentRefs({ name: 'be', tools: ['create-team', 'intent-mirror', 'Bash'] })
    const skillRefs = refs.filter((r) => r.linkType === 'uses-skill')
    expect(skillRefs.map((r) => r.toId)).toContain('create-team')
    expect(skillRefs.map((r) => r.toId)).toContain('intent-mirror')
    // 'Bash' has no hyphen → not a skill ref
    expect(skillRefs.map((r) => r.toId)).not.toContain('Bash')
  })

  it('body mentions known agent names → uses-agent refs', () => {
    const refs = extractAgentRefs({
      name: 'architect',
      body: 'Dispatch to the tester and fe agents.',
    })
    const agentRefs = refs.filter((r) => r.linkType === 'uses-agent')
    expect(agentRefs.map((r) => r.toId)).toContain('tester')
    expect(agentRefs.map((r) => r.toId)).toContain('fe')
  })

  it('self-reference excluded from agent mentions', () => {
    const refs = extractAgentRefs({ name: 'tester', body: 'The tester verifies all tests.' })
    const self = refs.filter((r) => r.toId === 'tester' && r.linkType === 'uses-agent')
    expect(self).toHaveLength(0)
  })

  it('no tools, no body → empty', () => {
    expect(extractAgentRefs({ name: 'be' })).toEqual([])
  })

  it('fromKind=agent, fromId=name on all refs', () => {
    const refs = extractAgentRefs({ name: 'fe', tools: ['create-team'] })
    for (const r of refs) {
      expect(r.fromKind).toBe('agent')
      expect(r.fromId).toBe('fe')
    }
  })

  it('malformed input → empty (defensive)', () => {
    // @ts-expect-error testing bad input
    expect(extractAgentRefs(null)).toEqual([])
  })
})

describe('extractSkillRefs', () => {
  it('scripts array → refers-file refs', () => {
    const refs = extractSkillRefs({ name: 'logs', scripts: ['scripts/analyze.sh'] })
    expect(refs).toHaveLength(1)
    expect(refs[0]!.linkType).toBe('refers-file')
    expect(refs[0]!.toId).toBe('scripts/analyze.sh')
  })

  it('no scripts → empty', () => {
    expect(extractSkillRefs({ name: 'intent-mirror' })).toEqual([])
  })

  it('empty scripts array → empty', () => {
    expect(extractSkillRefs({ name: 'x', scripts: [] })).toEqual([])
  })
})

describe('extractMcpRefs', () => {
  it('pluginId present → installed-by-plugin ref', () => {
    const refs = extractMcpRefs({ name: 'figma-mcp', pluginId: 'figma-plugin' })
    expect(refs).toHaveLength(1)
    expect(refs[0]!.linkType).toBe('installed-by-plugin')
    expect(refs[0]!.toId).toBe('figma-plugin')
    expect(refs[0]!.toKind).toBe('plugin')
  })

  it('no pluginId → empty', () => {
    expect(extractMcpRefs({ name: 'my-mcp' })).toEqual([])
  })
})

describe('extractPluginRefs', () => {
  it('provides agents, skills, hooks', () => {
    const refs = extractPluginRefs({
      name: 'my-plugin',
      agents: ['agent-a'],
      skills: ['skill-b'],
      hooks: ['hook-c'],
    })
    expect(refs.find((r) => r.linkType === 'provides-agent')?.toId).toBe('agent-a')
    expect(refs.find((r) => r.linkType === 'provides-skill')?.toId).toBe('skill-b')
    expect(refs.find((r) => r.linkType === 'provides-hook')?.toId).toBe('hook-c')
  })

  it('empty plugin → empty', () => {
    expect(extractPluginRefs({ name: 'empty-plugin' })).toEqual([])
  })
})

describe('extractStatusLineRefs', () => {
  it('command type → refers-file for exec path', () => {
    const refs = extractStatusLineRefs(
      { type: 'command', command: 'npx ccstatusline --flag' },
      'user-status',
    )
    expect(refs).toHaveLength(1)
    expect(refs[0]!.linkType).toBe('refers-file')
    expect(refs[0]!.toId).toBe('npx') // first token
    expect(refs[0]!.fromId).toBe('user-status')
  })

  it('type=none → empty', () => {
    expect(extractStatusLineRefs({ type: 'none' })).toEqual([])
  })
})

describe('extractRuleRefs', () => {
  it('always returns [] (leaf node MVP)', () => {
    expect(extractRuleRefs({ id: 'block-rm-rf' })).toEqual([])
  })
})
