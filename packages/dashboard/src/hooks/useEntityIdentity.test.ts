/**
 * useEntityIdentity tests — Sprint 6 / T32.
 *
 * Includes property-based test: for any sequence of setCurrent calls
 * (without calling save()), origin must equal the initial value.
 */
import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import * as fc from 'fast-check'
import { useEntityIdentity } from './useEntityIdentity'

describe('useEntityIdentity', () => {
  it('initializes origin and current to the provided initial value', () => {
    const { result } = renderHook(() => useEntityIdentity('hello'))
    expect(result.current.origin).toBe('hello')
    expect(result.current.current).toBe('hello')
    expect(result.current.isDirty).toBe(false)
  })

  it('origin is immutable across setCurrent calls', () => {
    const { result } = renderHook(() => useEntityIdentity('init'))

    act(() => result.current.setCurrent('changed'))
    expect(result.current.origin).toBe('init')
    expect(result.current.current).toBe('changed')
    expect(result.current.isDirty).toBe(true)
  })

  it('reset() reverts current to origin', () => {
    const { result } = renderHook(() => useEntityIdentity('original'))

    act(() => result.current.setCurrent('modified'))
    expect(result.current.isDirty).toBe(true)

    act(() => result.current.reset())
    expect(result.current.current).toBe('original')
    expect(result.current.isDirty).toBe(false)
  })

  it('save() commits current as the new origin', () => {
    const { result } = renderHook(() => useEntityIdentity('old'))

    act(() => result.current.setCurrent('new'))
    act(() => result.current.save())

    // After save, isDirty resets and origin reflects saved value
    expect(result.current.origin).toBe('new')
    expect(result.current.isDirty).toBe(false)
  })

  it('works with number type', () => {
    const { result } = renderHook(() => useEntityIdentity(42))

    act(() => result.current.setCurrent(100))
    expect(result.current.origin).toBe(42)
    expect(result.current.current).toBe(100)
    expect(result.current.isDirty).toBe(true)
  })

  it('isDirty uses Object.is — false for same reference value', () => {
    const obj = { id: 1 }
    const { result } = renderHook(() => useEntityIdentity(obj))

    act(() => result.current.setCurrent(obj)) // same reference
    expect(result.current.isDirty).toBe(false)
  })

  // ── Property-based test ───────────────────────────────────────────────────

  it('property: origin never changes from initial through any sequence of setCurrent calls', () => {
    fc.assert(
      fc.property(
        fc.string(), // initial value
        fc.array(fc.string(), { minLength: 0, maxLength: 20 }), // sequence of setCurrent calls
        (initial, edits) => {
          const { result } = renderHook(() => useEntityIdentity(initial))

          for (const edit of edits) {
            act(() => result.current.setCurrent(edit))
          }

          // Origin must always equal the initial value, regardless of edits
          expect(result.current.origin).toBe(initial)
        },
      ),
      { numRuns: 200 },
    )
  })

  it('property: after reset(), current always equals origin', () => {
    fc.assert(
      fc.property(
        fc.string(),
        fc.array(fc.string(), { minLength: 1, maxLength: 10 }),
        (initial, edits) => {
          const { result } = renderHook(() => useEntityIdentity(initial))

          for (const edit of edits) {
            act(() => result.current.setCurrent(edit))
          }
          act(() => result.current.reset())

          expect(result.current.current).toBe(result.current.origin)
          expect(result.current.isDirty).toBe(false)
        },
      ),
      { numRuns: 100 },
    )
  })
})
