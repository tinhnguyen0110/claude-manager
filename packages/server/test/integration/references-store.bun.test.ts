/** Sprint 35 T35-6 — Reference store integration tests */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { createDb, type CcmDb } from '../../src/db/index.js'
import {
  replaceRefsForEntity,
  getRefsTo,
  getRefsFrom,
  getAllBroken,
} from '../../src/references/store.js'
import type { RefKind, LinkType } from '../../src/references/types.js'

let dbHandle: ReturnType<typeof createDb>
let db: CcmDb

beforeEach(() => {
  dbHandle = createDb(':memory:')
  db = dbHandle.db
})
afterEach(() => dbHandle.close())

function ref(fromKind: RefKind, fromId: string, toKind: RefKind, toId: string, linkType: LinkType) {
  return { fromKind, fromId, toKind, toId, linkType }
}

describe('replaceRefsForEntity', () => {
  it('inserts refs and retrieves them', () => {
    replaceRefsForEntity(db, 'agent', 'be', [
      ref('agent', 'be', 'skill', 'create-team', 'uses-skill'),
    ])
    const { items } = getRefsFrom(db, 'agent', 'be')
    expect(items).toHaveLength(1)
    expect(items[0]!.toId).toBe('create-team')
    expect(items[0]!.linkType).toBe('uses-skill')
  })

  it('replace semantics: re-call replaces old refs', () => {
    replaceRefsForEntity(db, 'agent', 'be', [
      ref('agent', 'be', 'skill', 'old-skill', 'uses-skill'),
    ])
    replaceRefsForEntity(db, 'agent', 'be', [
      ref('agent', 'be', 'skill', 'new-skill', 'uses-skill'),
    ])
    const { items } = getRefsFrom(db, 'agent', 'be')
    expect(items).toHaveLength(1)
    expect(items[0]!.toId).toBe('new-skill') // old-skill gone
  })

  it('empty refs clears all outbound refs for entity', () => {
    replaceRefsForEntity(db, 'agent', 'be', [ref('agent', 'be', 'skill', 'x', 'uses-skill')])
    replaceRefsForEntity(db, 'agent', 'be', [])
    const { items } = getRefsFrom(db, 'agent', 'be')
    expect(items).toHaveLength(0)
  })

  it('replace only affects entity being replaced, not others', () => {
    replaceRefsForEntity(db, 'agent', 'be', [ref('agent', 'be', 'skill', 'x', 'uses-skill')])
    replaceRefsForEntity(db, 'agent', 'fe', [ref('agent', 'fe', 'skill', 'y', 'uses-skill')])
    replaceRefsForEntity(db, 'agent', 'be', []) // clear be's refs
    expect(getRefsFrom(db, 'agent', 'fe').items).toHaveLength(1) // fe's refs intact
  })

  it('UNIQUE constraint: duplicate refs deduplicated (onConflictDoNothing)', () => {
    replaceRefsForEntity(db, 'agent', 'be', [
      ref('agent', 'be', 'skill', 'x', 'uses-skill'),
      ref('agent', 'be', 'skill', 'x', 'uses-skill'), // duplicate
    ])
    const { total } = getRefsFrom(db, 'agent', 'be')
    expect(total).toBe(1)
  })

  it('broken refs (to_id not in entity table) are recorded', () => {
    replaceRefsForEntity(db, 'agent', 'be', [
      ref('agent', 'be', 'skill', 'ghost-skill', 'uses-skill'), // ghost-skill doesn't exist
    ])
    const { items } = getRefsFrom(db, 'agent', 'be')
    expect(items).toHaveLength(1) // still stored
    expect(items[0]!.toId).toBe('ghost-skill')
  })
})

describe('getRefsTo', () => {
  beforeEach(() => {
    replaceRefsForEntity(db, 'agent', 'be', [
      ref('agent', 'be', 'skill', 'create-team', 'uses-skill'),
    ])
    replaceRefsForEntity(db, 'agent', 'fe', [
      ref('agent', 'fe', 'skill', 'create-team', 'uses-skill'),
    ])
    replaceRefsForEntity(db, 'plugin', 'my-plugin', [
      ref('plugin', 'my-plugin', 'skill', 'create-team', 'provides-skill'),
    ])
  })

  it('returns refs to create-team skill', () => {
    const { items, total } = getRefsTo(db, 'skill', 'create-team')
    expect(total).toBe(3)
    expect(items.map((r) => r.fromId)).toContain('be')
    expect(items.map((r) => r.fromId)).toContain('fe')
    expect(items.map((r) => r.fromId)).toContain('my-plugin')
  })

  it('empty result for unknown entity', () => {
    const { items, total } = getRefsTo(db, 'skill', 'no-such')
    expect(items).toHaveLength(0)
    expect(total).toBe(0)
  })

  it('pagination: limit/offset', () => {
    const p1 = getRefsTo(db, 'skill', 'create-team', { limit: 2, offset: 0 })
    expect(p1.items).toHaveLength(2)
    expect(p1.total).toBe(3)

    const p2 = getRefsTo(db, 'skill', 'create-team', { limit: 2, offset: 2 })
    expect(p2.items).toHaveLength(1)
    expect(p2.total).toBe(3)
  })
})

describe('getRefsFrom', () => {
  it('returns refs from agent be', () => {
    replaceRefsForEntity(db, 'agent', 'be', [
      ref('agent', 'be', 'skill', 'create-team', 'uses-skill'),
      ref('agent', 'be', 'agent', 'tester', 'uses-agent'),
    ])
    const { items, total } = getRefsFrom(db, 'agent', 'be')
    expect(total).toBe(2)
    expect(items.map((r) => r.linkType)).toContain('uses-skill')
    expect(items.map((r) => r.linkType)).toContain('uses-agent')
  })

  it('empty for entity with no outbound refs', () => {
    const { items } = getRefsFrom(db, 'agent', 'nonexistent')
    expect(items).toHaveLength(0)
  })
})

describe('getAllBroken', () => {
  it('stub returns [] (Sprint 35D impl)', () => {
    replaceRefsForEntity(db, 'agent', 'be', [ref('agent', 'be', 'skill', 'ghost', 'uses-skill')])
    expect(getAllBroken(db)).toEqual([])
  })
})
