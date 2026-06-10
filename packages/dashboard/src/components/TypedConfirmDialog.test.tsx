/**
 * Tests for TypedConfirmDialog — Sprint 8 / T_41.
 *
 * Verifies the security invariants of the danger-zone confirmation:
 *   - Confirm button is DISABLED until user types the exact keyword
 *   - Wrong-case input does not unlock (RESET ≠ Reset ≠ reset)
 *   - Escape key cancels
 *   - Backdrop click cancels
 *   - Submitting via Enter is blocked when keyword doesn't match
 *   - onConfirm is only called once when keyword matches
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TypedConfirmDialog } from './TypedConfirmDialog'

describe('TypedConfirmDialog', () => {
  let onConfirm: ReturnType<typeof vi.fn>
  let onCancel: ReturnType<typeof vi.fn>

  beforeEach(() => {
    onConfirm = vi.fn()
    onCancel = vi.fn()
  })

  function renderDialog(keyword: string = 'RESET', open: boolean = true) {
    return render(
      <TypedConfirmDialog
        open={open}
        title="Reset config"
        description="This will reset everything."
        keyword={keyword}
        onConfirm={onConfirm}
        onCancel={onCancel}
        data-testid="t"
      />,
    )
  }

  it('does NOT render when open=false', () => {
    renderDialog('RESET', false)
    expect(screen.queryByTestId('t-dialog')).not.toBeInTheDocument()
  })

  it('renders dialog with title, description, and keyword', () => {
    renderDialog('RESET')
    expect(screen.getByTestId('t-dialog')).toBeInTheDocument()
    expect(screen.getByText('Reset config', { exact: false })).toBeInTheDocument()
    expect(screen.getByText('This will reset everything.')).toBeInTheDocument()
    expect(screen.getByText('RESET')).toBeInTheDocument()
  })

  it('confirm button is DISABLED initially', () => {
    renderDialog('RESET')
    const confirm = screen.getByTestId('t-confirm') as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
  })

  it('confirm button stays DISABLED on partial keyword', async () => {
    const user = userEvent.setup()
    renderDialog('RESET')
    const input = screen.getByTestId('t-input')
    await user.type(input, 'RES')
    const confirm = screen.getByTestId('t-confirm') as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
  })

  it('case-sensitive: lowercase does NOT unlock', async () => {
    const user = userEvent.setup()
    renderDialog('RESET')
    await user.type(screen.getByTestId('t-input'), 'reset')
    expect((screen.getByTestId('t-confirm') as HTMLButtonElement).disabled).toBe(true)
  })

  it('exact match enables confirm button', async () => {
    const user = userEvent.setup()
    renderDialog('RESET')
    await user.type(screen.getByTestId('t-input'), 'RESET')
    expect((screen.getByTestId('t-confirm') as HTMLButtonElement).disabled).toBe(false)
  })

  it('clicking confirm with matching keyword fires onConfirm exactly once', async () => {
    const user = userEvent.setup()
    renderDialog('RESET')
    await user.type(screen.getByTestId('t-input'), 'RESET')
    await user.click(screen.getByTestId('t-confirm'))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('clicking cancel fires onCancel and not onConfirm', async () => {
    const user = userEvent.setup()
    renderDialog('RESET')
    await user.type(screen.getByTestId('t-input'), 'RESET')
    await user.click(screen.getByTestId('t-cancel'))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('Escape key cancels even when keyword is matched', async () => {
    const user = userEvent.setup()
    renderDialog('RESET')
    await user.type(screen.getByTestId('t-input'), 'RESET')
    await user.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('backdrop click cancels', async () => {
    const user = userEvent.setup()
    renderDialog('RESET')
    await user.click(screen.getByTestId('t'))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('clicking inside the dialog does NOT cancel (stop propagation)', async () => {
    const user = userEvent.setup()
    renderDialog('RESET')
    await user.click(screen.getByTestId('t-dialog'))
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('Enter submits when keyword matches', async () => {
    const user = userEvent.setup()
    renderDialog('RESET')
    await user.type(screen.getByTestId('t-input'), 'RESET{Enter}')
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('Enter does NOT submit when keyword does not match', async () => {
    const user = userEvent.setup()
    renderDialog('RESET')
    await user.type(screen.getByTestId('t-input'), 'RES{Enter}')
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('different keyword (WIPE) requires WIPE, not RESET', async () => {
    const user = userEvent.setup()
    renderDialog('WIPE')
    await user.type(screen.getByTestId('t-input'), 'RESET')
    expect((screen.getByTestId('t-confirm') as HTMLButtonElement).disabled).toBe(true)
    await user.clear(screen.getByTestId('t-input'))
    await user.type(screen.getByTestId('t-input'), 'WIPE')
    expect((screen.getByTestId('t-confirm') as HTMLButtonElement).disabled).toBe(false)
  })

  it('reopening clears previously typed input', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <TypedConfirmDialog
        open={true}
        title="x"
        description="y"
        keyword="RESET"
        onConfirm={onConfirm}
        onCancel={onCancel}
        data-testid="t"
      />,
    )
    await user.type(screen.getByTestId('t-input'), 'RESET')
    rerender(
      <TypedConfirmDialog
        open={false}
        title="x"
        description="y"
        keyword="RESET"
        onConfirm={onConfirm}
        onCancel={onCancel}
        data-testid="t"
      />,
    )
    rerender(
      <TypedConfirmDialog
        open={true}
        title="x"
        description="y"
        keyword="RESET"
        onConfirm={onConfirm}
        onCancel={onCancel}
        data-testid="t"
      />,
    )
    // Confirm should be disabled again
    expect((screen.getByTestId('t-confirm') as HTMLButtonElement).disabled).toBe(true)
  })
})
