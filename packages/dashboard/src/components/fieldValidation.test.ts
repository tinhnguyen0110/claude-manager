/**
 * fieldValidation tests — Sprint 6 / T32.
 */
import { describe, it, expect } from 'vitest'
import { validateLength, validateRegex, validateRange } from './fieldValidation'

describe('validateLength', () => {
  it('returns null when value is within bounds', () => {
    expect(validateLength('hello', { min: 1, max: 10 })).toBeNull()
  })

  it('returns error when too short', () => {
    const err = validateLength('hi', { min: 5 })
    expect(err).not.toBeNull()
    expect(err).toContain('at least 5')
  })

  it('returns error when too long', () => {
    const err = validateLength('toolong', { max: 4 })
    expect(err).not.toBeNull()
    expect(err).toContain('at most 4')
  })

  it('returns null for empty string when min is 0', () => {
    expect(validateLength('', { min: 0, max: 100 })).toBeNull()
  })

  it('uses custom label in error message', () => {
    const err = validateLength('x', { min: 3, label: 'Name' })
    expect(err).toContain('Name')
  })
})

describe('validateRegex', () => {
  it('returns null when pattern matches', () => {
    expect(validateRegex('abc123', /^[a-z0-9]+$/, 'Invalid')).toBeNull()
  })

  it('returns message when pattern does not match', () => {
    const err = validateRegex('abc!', /^[a-z0-9]+$/, 'Alphanumeric only')
    expect(err).toBe('Alphanumeric only')
  })
})

describe('validateRange', () => {
  it('returns null when value is within range', () => {
    expect(validateRange(5, { min: 1, max: 10 })).toBeNull()
  })

  it('returns error when below minimum', () => {
    const err = validateRange(0, { min: 1 })
    expect(err).not.toBeNull()
    expect(err).toContain('≥ 1')
  })

  it('returns error when above maximum', () => {
    const err = validateRange(100, { max: 65535 - 1, min: 1 })
    expect(err).toBeNull()
    // Above max
    const err2 = validateRange(99999, { max: 65535 })
    expect(err2).not.toBeNull()
  })

  it('returns error for NaN', () => {
    expect(validateRange(NaN, { min: 0, max: 100 })).not.toBeNull()
  })

  it('returns error for Infinity', () => {
    expect(validateRange(Infinity, {})).not.toBeNull()
  })
})
