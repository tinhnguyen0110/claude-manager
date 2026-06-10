/** Sprint 35 T35-6 — Reference types + Zod schema tests */

import { describe, expect, it } from 'bun:test'
import { ReferenceSchema, RefKindZ, LinkTypeZ, makeRefId } from '../../src/references/types.js'

describe('RefKindZ', () => {
  it('accepts all valid kinds', () => {
    for (const k of ['agent', 'skill', 'mcp', 'plugin', 'status-line', 'rule', 'hook']) {
      expect(RefKindZ.safeParse(k).success).toBe(true)
    }
  })
  it('rejects unknown kind', () => {
    expect(RefKindZ.safeParse('session').success).toBe(false)
    expect(RefKindZ.safeParse('').success).toBe(false)
  })
})

describe('LinkTypeZ', () => {
  const valid = [
    'uses-skill',
    'uses-mcp',
    'uses-agent',
    'uses-rule',
    'triggers-hook',
    'refers-file',
    'installed-by-plugin',
    'provides-agent',
    'provides-skill',
    'provides-hook',
  ]
  it('accepts all valid link types', () => {
    for (const t of valid) expect(LinkTypeZ.safeParse(t).success).toBe(true)
  })
  it('rejects unknown type', () => {
    expect(LinkTypeZ.safeParse('depends-on').success).toBe(false)
  })
})

describe('ReferenceSchema', () => {
  const valid = {
    id: 'agent:be:skill:create-team:uses-skill',
    fromKind: 'agent',
    fromId: 'be',
    toKind: 'skill',
    toId: 'create-team',
    linkType: 'uses-skill',
    createdAt: 1778000000000,
  }

  it('accepts valid reference', () => {
    expect(ReferenceSchema.safeParse(valid).success).toBe(true)
  })
  it('rejects missing id', () => {
    const { id: _, ...noId } = valid
    expect(ReferenceSchema.safeParse(noId).success).toBe(false)
  })
  it('rejects invalid fromKind', () => {
    expect(ReferenceSchema.safeParse({ ...valid, fromKind: 'session' }).success).toBe(false)
  })
  it('rejects invalid linkType', () => {
    expect(ReferenceSchema.safeParse({ ...valid, linkType: 'unknown' }).success).toBe(false)
  })
  it('rejects zero createdAt', () => {
    expect(ReferenceSchema.safeParse({ ...valid, createdAt: 0 }).success).toBe(false)
  })
  it('rejects empty fromId', () => {
    expect(ReferenceSchema.safeParse({ ...valid, fromId: '' }).success).toBe(false)
  })
})

describe('makeRefId', () => {
  it('produces deterministic id', () => {
    const id = makeRefId('agent', 'be', 'skill', 'create-team', 'uses-skill')
    expect(id).toBe('agent:be:skill:create-team:uses-skill')
  })
  it('same args → same id', () => {
    const a = makeRefId('plugin', 'figma', 'agent', 'figma-agent', 'provides-agent')
    const b = makeRefId('plugin', 'figma', 'agent', 'figma-agent', 'provides-agent')
    expect(a).toBe(b)
  })
  it('different args → different id', () => {
    const a = makeRefId('agent', 'be', 'skill', 'x', 'uses-skill')
    const b = makeRefId('agent', 'fe', 'skill', 'x', 'uses-skill')
    expect(a).not.toBe(b)
  })
})
