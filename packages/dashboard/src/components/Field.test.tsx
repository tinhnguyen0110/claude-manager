/**
 * Field tests — Sprint 6 / T32.
 *
 * ≥ 12 tests covering: debounced auto-save, save-button dirty+cancel,
 * secret forces save-button, dangerous confirm dialog, error display,
 * Enter blocked in save-button mode, type safety variants.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Field } from './Field'
import { validateLength, validateRegex, validateRange } from './fieldValidation'

// ─── Helpers ─────────────────────────────────────────────────────────────────

function renderTextField(props: Partial<Parameters<typeof Field<string>>[0]> = {}) {
  const onChange = vi.fn()
  const utils = render(
    <Field<string>
      label="Test field"
      value="initial"
      onChange={onChange}
      data-testid="f"
      {...props}
    />,
  )
  return { onChange, ...utils }
}

// ─── Debounced mode ───────────────────────────────────────────────────────────

describe('Field — debounced mode', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('fires onChange after 350ms debounce', async () => {
    const { onChange } = renderTextField({ mode: 'debounced', debounceMs: 350 })
    const input = screen.getByTestId('f-input')

    fireEvent.change(input, { target: { value: 'hello' } })
    expect(onChange).not.toHaveBeenCalled()

    await act(async () => {
      vi.advanceTimersByTime(350)
    })
    expect(onChange).toHaveBeenCalledWith('hello')
  })

  it('debounces rapid keystrokes — only fires once for final value', async () => {
    const { onChange } = renderTextField({ mode: 'debounced', debounceMs: 350 })
    const input = screen.getByTestId('f-input')

    fireEvent.change(input, { target: { value: 'a' } })
    fireEvent.change(input, { target: { value: 'ab' } })
    fireEvent.change(input, { target: { value: 'abc' } })

    await act(async () => {
      vi.advanceTimersByTime(350)
    })

    expect(onChange).toHaveBeenCalledOnce()
    expect(onChange).toHaveBeenCalledWith('abc')
  })

  it('does not show save/cancel buttons in debounced mode', () => {
    renderTextField({ mode: 'debounced' })
    expect(screen.queryByTestId('f-save')).not.toBeInTheDocument()
    expect(screen.queryByTestId('f-cancel')).not.toBeInTheDocument()
  })
})

// ─── Save-button mode ─────────────────────────────────────────────────────────

describe('Field — save-button mode', () => {
  it('shows Save and Cancel buttons', () => {
    renderTextField({ mode: 'save-button' })
    expect(screen.getByTestId('f-save')).toBeInTheDocument()
    expect(screen.getByTestId('f-cancel')).toBeInTheDocument()
  })

  it('shows unsaved pill when value is changed', async () => {
    const user = userEvent.setup()
    renderTextField({ mode: 'save-button' })

    await user.clear(screen.getByTestId('f-input'))
    await user.type(screen.getByTestId('f-input'), 'changed')

    expect(screen.getByTestId('f-unsaved-pill')).toBeInTheDocument()
  })

  it('does NOT call onChange until Save is clicked', async () => {
    const user = userEvent.setup()
    const { onChange } = renderTextField({ mode: 'save-button' })

    await user.clear(screen.getByTestId('f-input'))
    await user.type(screen.getByTestId('f-input'), 'new value')

    expect(onChange).not.toHaveBeenCalled()

    await user.click(screen.getByTestId('f-save'))
    expect(onChange).toHaveBeenCalledWith('new value')
  })

  it('Cancel reverts to original value without calling onChange', async () => {
    const user = userEvent.setup()
    const { onChange } = renderTextField({ mode: 'save-button', value: 'original' })
    const input = screen.getByTestId('f-input')

    await user.clear(input)
    await user.type(input, 'changed')
    await user.click(screen.getByTestId('f-cancel'))

    expect(input).toHaveValue('original')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('blocks Enter key from submitting in save-button mode (anti-fat-finger)', async () => {
    const user = userEvent.setup()
    const { onChange } = renderTextField({ mode: 'save-button' })
    const input = screen.getByTestId('f-input')

    // Type something so Save would fire if Enter worked
    await user.type(input, 'test')

    // Press Enter — should NOT trigger onChange (save is not triggered by Enter)
    await user.keyboard('{Enter}')

    // onChange should not have been called
    expect(onChange).not.toHaveBeenCalled()
  })
})

// ─── Secret mode (security invariant) ────────────────────────────────────────

describe('Field — secret mode', () => {
  it('secret=true forces save-button mode even when mode="debounced"', () => {
    // Security invariant: cannot be overridden by mode prop
    renderTextField({ secret: true, mode: 'debounced' })
    expect(screen.getByTestId('f-save')).toBeInTheDocument()
  })

  it('secret=true renders password input type', () => {
    renderTextField({ secret: true })
    expect(screen.getByTestId('f-input')).toHaveAttribute('type', 'password')
  })
})

// ─── Dangerous mode ───────────────────────────────────────────────────────────

describe('Field — dangerous mode', () => {
  it('dangerous=true forces save-button mode', () => {
    renderTextField({ dangerous: true, mode: 'debounced' })
    expect(screen.getByTestId('f-save')).toBeInTheDocument()
  })

  it('shows inline confirm dialog when Save is clicked', async () => {
    const user = userEvent.setup()
    renderTextField({ dangerous: true })

    const input = screen.getByTestId('f-input')
    await user.clear(input)
    await user.type(input, 'dangerous-value')
    await user.click(screen.getByTestId('f-save'))

    expect(screen.getByTestId('f-confirm')).toBeInTheDocument()
  })

  it('confirm OK calls onChange', async () => {
    const user = userEvent.setup()
    const { onChange } = renderTextField({ dangerous: true })

    await user.clear(screen.getByTestId('f-input'))
    await user.type(screen.getByTestId('f-input'), 'danger')
    await user.click(screen.getByTestId('f-save'))
    await user.click(screen.getByTestId('f-confirm-ok'))

    expect(onChange).toHaveBeenCalledWith('danger')
  })

  it('confirm Cancel dismisses without calling onChange', async () => {
    const user = userEvent.setup()
    const { onChange } = renderTextField({ dangerous: true })

    await user.clear(screen.getByTestId('f-input'))
    await user.type(screen.getByTestId('f-input'), 'danger')
    await user.click(screen.getByTestId('f-save'))
    await user.click(screen.getByTestId('f-confirm-cancel'))

    expect(screen.queryByTestId('f-confirm')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })
})

// ─── Error states ─────────────────────────────────────────────────────────────

describe('Field — error states', () => {
  it('renders client-side error with aria-live="polite"', () => {
    renderTextField({ error: 'Too short' })
    const el = screen.getByTestId('f-error')
    expect(el).toHaveTextContent('Too short')
    expect(el).toHaveAttribute('aria-live', 'polite')
  })

  it('renders serverError inline', () => {
    renderTextField({ serverError: 'Save failed — retry' })
    expect(screen.getByTestId('f-error')).toHaveTextContent('Save failed — retry')
  })

  it('marks input aria-invalid when error present', () => {
    renderTextField({ error: 'Required' })
    expect(screen.getByTestId('f-input')).toHaveAttribute('aria-invalid', 'true')
  })
})

// ─── Type variants ────────────────────────────────────────────────────────────

describe('Field — number type', () => {
  it('calls onChange with a number (not string) in save-button mode', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Field<number>
        label="Port"
        type="number"
        value={7777}
        onChange={onChange}
        mode="save-button"
        data-testid="n"
      />,
    )

    await user.clear(screen.getByTestId('n-input'))
    await user.type(screen.getByTestId('n-input'), '3456')
    await user.click(screen.getByTestId('n-save'))

    expect(onChange).toHaveBeenCalledWith(3456)
  })
})

describe('Field — toggle type', () => {
  it('calls onChange with boolean when toggled + saved in save-button mode', async () => {
    const onChange = vi.fn()
    render(
      <Field<boolean>
        label="Enable feature"
        type="toggle"
        value={false}
        onChange={onChange}
        mode="save-button"
        data-testid="t"
      />,
    )
    // Toggle changes local state → Save button submits it
    await userEvent.click(screen.getByTestId('t-toggle'))
    await userEvent.click(screen.getByTestId('t-save'))
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('calls onChange with boolean in debounced mode (immediate for toggles)', async () => {
    const onChange = vi.fn()
    render(
      <Field<boolean>
        label="Enable toggle"
        type="toggle"
        value={false}
        onChange={onChange}
        mode="debounced"
        data-testid="t2"
      />,
    )
    await userEvent.click(screen.getByTestId('t2-toggle'))
    // Toggles fire onChange immediately (not debounced — UX requirement)
    expect(onChange).toHaveBeenCalledWith(true)
  })
})

// ─── Validation helpers ───────────────────────────────────────────────────────

describe('validateLength', () => {
  it('passes within bounds', () => expect(validateLength('hello', { min: 1, max: 10 })).toBeNull())
  it('fails below min', () => expect(validateLength('hi', { min: 5 })).toContain('at least 5'))
  it('fails above max', () => expect(validateLength('toolong', { max: 4 })).toContain('at most 4'))
  it('uses custom label', () =>
    expect(validateLength('x', { min: 3, label: 'Name' })).toContain('Name'))
})

describe('validateRegex', () => {
  it('passes when pattern matches', () =>
    expect(validateRegex('abc', /^[a-z]+$/, 'Bad')).toBeNull())
  it('returns message on mismatch', () =>
    expect(validateRegex('abc!', /^[a-z]+$/, 'Bad')).toBe('Bad'))
})

describe('validateRange', () => {
  it('passes in range', () => expect(validateRange(5, { min: 1, max: 10 })).toBeNull())
  it('fails below min', () => expect(validateRange(0, { min: 1 })).toContain('≥ 1'))
  it('fails for NaN', () => expect(validateRange(NaN, {})).not.toBeNull())
})
