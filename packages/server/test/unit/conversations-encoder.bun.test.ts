/**
 * Sprint 36 T36-6 — project-encoder unit tests.
 */

import { describe, expect, it } from 'bun:test'
import {
  decodeProjectPath,
  encodeProjectPath,
  isSafePathSegment,
} from '../../src/conversations/project-encoder.js'

describe('encodeProjectPath', () => {
  it('replaces forward slashes with dashes', () => {
    expect(encodeProjectPath('/home/alice/proj')).toBe('-home-alice-proj')
  })

  it('replaces backslashes with dashes', () => {
    expect(encodeProjectPath('C:\\Users\\Alice\\proj')).toBe('C--Users-Alice-proj')
  })

  it('replaces colons (Windows drive letters)', () => {
    expect(encodeProjectPath('C:/proj')).toBe('C--proj')
  })

  it('handles empty string', () => {
    expect(encodeProjectPath('')).toBe('')
  })

  it('replaces underscores with dashes (Claude Code convention)', () => {
    expect(encodeProjectPath('/home/Disk_C/my-proj/nested')).toBe('-home-Disk-C-my-proj-nested')
  })

  it('matches the real CCM project directory naming', () => {
    expect(encodeProjectPath('/home/watercry/Disk_C/Data/Tinhdev/ClaudeManager')).toBe(
      '-home-watercry-Disk-C-Data-Tinhdev-ClaudeManager',
    )
  })
})

describe('decodeProjectPath', () => {
  it('returns null for empty string', () => {
    expect(decodeProjectPath('')).toBe(null)
  })

  it('best-effort reverses dashes to slashes', () => {
    expect(decodeProjectPath('-home-alice-proj')).toBe('/home/alice/proj')
  })

  it('round-trips dash-free paths losslessly', () => {
    const orig = '/home/watercry/projects/myapp'
    expect(decodeProjectPath(encodeProjectPath(orig))).toBe(orig)
  })
})

describe('isSafePathSegment', () => {
  it('accepts alphanumeric', () => {
    expect(isSafePathSegment('abc123')).toBe(true)
  })

  it('accepts dashes and underscores', () => {
    expect(isSafePathSegment('foo-bar_baz-123')).toBe(true)
  })

  it('rejects path traversal with ..', () => {
    expect(isSafePathSegment('..')).toBe(false)
    expect(isSafePathSegment('../etc')).toBe(false)
  })

  it('rejects forward slash', () => {
    expect(isSafePathSegment('foo/bar')).toBe(false)
  })

  it('rejects null byte', () => {
    expect(isSafePathSegment('foo\x00bar')).toBe(false)
  })

  it('rejects empty string', () => {
    expect(isSafePathSegment('')).toBe(false)
  })

  it('rejects spaces', () => {
    expect(isSafePathSegment('foo bar')).toBe(false)
  })
})
