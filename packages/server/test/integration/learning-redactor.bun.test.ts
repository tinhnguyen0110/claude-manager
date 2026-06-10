/**
 * Sprint 30 T30-4 — Learning redactor + miner stub tests.
 */

import { describe, expect, it } from 'bun:test'
import { redactPaths, redactSecrets, redactPII, redactAll } from '../../src/learning/redactor.js'
import { mineInsights } from '../../src/learning/miner-stub.js'

// ─── redactPaths ──────────────────────────────────────────────────────────────

describe('redactPaths', () => {
  it('/home/<user>/... → ~/...', () => {
    expect(redactPaths('/home/watercry/foo')).toBe('~/foo')
  })

  it('/Users/<user>/... → ~/...', () => {
    expect(redactPaths('/Users/alice/bar')).toBe('~/bar')
  })

  it('/root → ~', () => {
    expect(redactPaths('/root')).toBe('~')
  })

  it('/root/nested → ~/nested', () => {
    expect(redactPaths('/root/nested')).toBe('~/nested')
  })

  it('multiple paths in one string', () => {
    const result = redactPaths('/home/alice/a and /home/bob/b')
    expect(result).toBe('~/a and ~/b')
  })

  it('path-free text unchanged', () => {
    expect(redactPaths('just a regular string')).toBe('just a regular string')
  })
})

// ─── redactSecrets ────────────────────────────────────────────────────────────

describe('redactSecrets', () => {
  it('Anthropic key redacted', () => {
    const r = redactSecrets('key: sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUVWXYZ123456789')
    expect(r).toContain('sk-ant-***REDACTED***')
    expect(r).not.toContain('ABCDEFGHIJKLMNOP')
  })

  it('AWS access key redacted', () => {
    expect(redactSecrets('AKIA1234567890ABCDEF')).toContain('AKIA***REDACTED***')
  })

  it('GitHub ghp_ token redacted', () => {
    const r = redactSecrets('ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefg123')
    expect(r).toContain('gh*_***REDACTED***')
  })

  it('GitHub ghs_ token redacted', () => {
    const r = redactSecrets('ghs_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefg123')
    expect(r).toContain('gh*_***REDACTED***')
  })

  it('JWT redacted', () => {
    const jwt =
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'
    expect(redactSecrets(jwt)).toBe('***JWT-REDACTED***')
  })

  it('32-char hex blob redacted', () => {
    const r = redactSecrets('hash: abcdef0123456789abcdef0123456789')
    expect(r).toContain('***HEX-REDACTED***')
  })

  it('64-char hex blob redacted', () => {
    const r = redactSecrets('sha: ' + 'a'.repeat(64))
    expect(r).toContain('***HEX-REDACTED***')
  })

  it('short hex (< 32 chars) NOT redacted', () => {
    expect(redactSecrets('0x1a2b3c')).toBe('0x1a2b3c')
  })

  it('secret-free text unchanged', () => {
    expect(redactSecrets('no secrets here')).toBe('no secrets here')
  })
})

// ─── redactPII ────────────────────────────────────────────────────────────────

describe('redactPII', () => {
  it('email redacted', () => {
    expect(redactPII('user@example.com')).toBe('***EMAIL-REDACTED***')
  })

  it('IPv4 redacted', () => {
    expect(redactPII('connect to 192.168.1.1')).toContain('***IP-REDACTED***')
  })

  it('multiple emails in one string', () => {
    const r = redactPII('a@b.com and c@d.org')
    expect(r).not.toContain('@')
  })

  it('PII-free text unchanged', () => {
    expect(redactPII('just text')).toBe('just text')
  })
})

// ─── redactAll (composite) ────────────────────────────────────────────────────

describe('redactAll', () => {
  it('applies paths + secrets + PII in one call', () => {
    const dirty =
      '/home/alice/config has key sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUVWXYZ and user@x.com'
    const clean = redactAll(dirty)
    expect(clean).not.toContain('/home/alice')
    expect(clean).not.toContain('sk-ant-api03-ABC')
    expect(clean).not.toContain('@x.com')
    expect(clean).toContain('~')
    expect(clean).toContain('sk-ant-***REDACTED***')
    expect(clean).toContain('***EMAIL-REDACTED***')
  })

  it('empty input → empty output', () => {
    expect(redactAll('')).toBe('')
  })

  it('clean text passes through unchanged', () => {
    expect(redactAll('just a regular sentence')).toBe('just a regular sentence')
  })
})

// ─── mineInsights stub ────────────────────────────────────────────────────────

describe('mineInsights stub', () => {
  it('returns empty array', async () => {
    const result = await mineInsights(['session-1', 'session-2'])
    expect(result).toEqual([])
  })

  it('returns empty array for empty input', async () => {
    expect(await mineInsights([])).toEqual([])
  })

  it('is async (returns Promise)', () => {
    const p = mineInsights(['x'])
    expect(p).toBeInstanceOf(Promise)
  })
})
