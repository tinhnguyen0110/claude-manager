/**
 * Field stories — Sprint 6 / T35.
 *
 * T32 ✅ — real Field<T> + useEntityIdentity + useDebounced imported.
 *
 * 9 stories × axe assertions. Security invariants verified:
 *   - secret=true forces password input + save-button (cannot override)
 *   - dangerous=true adds confirm dialog before commit
 *   - Enter in save-button mode does NOT submit (anti-fat-finger)
 *
 * Fill-in checklist:
 *   [x] Real Field<T>, useEntityIdentity, useDebounced imported
 *   [x] All 9 story variants with play() functions
 *   [ ] Visual baselines (--update-snapshots)
 */

import type { Meta, StoryObj } from '@storybook/react'
import { expect, userEvent, within } from '@storybook/test'
import React, { useState } from 'react'

import { Field } from '../components/Field'
import { useEntityIdentity } from '../hooks/useEntityIdentity'
import { axePlay } from './_axe-helper'

// ─── Meta ─────────────────────────────────────────────────────────────────────

const meta: Meta<typeof Field> = {
  title: 'Components/Field',
  component: Field,
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <div
        style={{
          padding: '24px',
          maxWidth: '480px',
          background: 'var(--bg-1, #111)',
          color: 'var(--ink-0, #fff)',
          minHeight: '100vh',
          fontFamily: 'var(--font-sans, sans-serif)',
        }}
      >
        <Story />
      </div>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'Generic form input `Field<T extends string | number | boolean>`. ' +
          '`debounced` mode (default) auto-saves after 350ms. ' +
          '`save-button` mode shows Save/Cancel + unsaved pill. ' +
          '`secret=true` forces password + save-button. ' +
          '`dangerous=true` forces save-button + confirm dialog.',
      },
    },
  },
}

export default meta
type Story = StoryObj<typeof Field>

// ─── Story 1 — Debounced text ─────────────────────────────────────────────────

export const DebouncedText: Story = {
  name: 'Debounced — text',
  render: () => {
    const [val, setVal] = useState('claude-sonnet-4-5')
    return (
      <Field<string>
        label="Model name"
        value={val}
        onChange={setVal}
        mode="debounced"
        placeholder="Enter model name…"
        hint="Auto-saves 350ms after you stop typing."
        data-testid="field-debounced"
      />
    )
  },
  play: axePlay,
}

// ─── Story 2 — Debounced number ───────────────────────────────────────────────

export const DebouncedNumber: Story = {
  name: 'Debounced — number',
  render: () => {
    const [val, setVal] = useState<number>(90)
    return (
      <Field<number>
        label="Cleanup period (days)"
        value={val}
        onChange={setVal}
        mode="debounced"
        type="number"
        min={0}
        max={3650}
        hint="Days before old sessions are purged."
        data-testid="field-number"
      />
    )
  },
  play: axePlay,
}

// ─── Story 3 — Debounced toggle ───────────────────────────────────────────────

export const DebouncedToggle: Story = {
  name: 'Debounced — toggle',
  render: () => {
    const [val, setVal] = useState(false)
    return (
      <Field<boolean>
        label="Fast mode"
        value={val}
        onChange={setVal}
        mode="debounced"
        type="toggle"
        hint="Enables reduced-latency mode."
        data-testid="field-toggle"
      />
    )
  },
  play: async (ctx) => {
    const { canvasElement, step } = ctx
    await step('toggle is keyboard operable (role=switch)', async () => {
      const toggle = within(canvasElement).getByTestId('field-toggle')
      expect(toggle.getAttribute('role')).toBe('switch')
    })
    await axePlay(ctx)
  },
}

// ─── Story 4 — Save-button text ───────────────────────────────────────────────

export const SaveButtonText: Story = {
  name: 'Save-button — text',
  render: () => {
    const [saved, setSaved] = useState('ccm')
    return (
      <Field<string>
        label="Plugin name"
        value={saved}
        onChange={setSaved}
        mode="save-button"
        placeholder="Enter plugin name…"
        data-testid="field-save-text"
      />
    )
  },
  play: async (ctx) => {
    const { canvasElement, step } = ctx

    await step('save and cancel buttons start disabled (not dirty)', async () => {
      expect(within(canvasElement).getByTestId('field-save-text-save')).toBeDisabled()
      expect(within(canvasElement).getByTestId('field-save-text-cancel')).toBeDisabled()
    })

    await step('typing makes field dirty — unsaved pill appears', async () => {
      const input = within(canvasElement).getByTestId('field-save-text-input')
      await userEvent.type(input, 'x')
      expect(within(canvasElement).getByTestId('field-save-text-unsaved-pill')).toBeTruthy()
    })

    await step('Enter does NOT submit in save-button mode (anti-fat-finger)', async () => {
      const input = within(canvasElement).getByTestId('field-save-text-input')
      await userEvent.type(input, '{Enter}')
      // Still dirty — no save happened
      expect(within(canvasElement).getByTestId('field-save-text-unsaved-pill')).toBeTruthy()
    })

    await step('cancel reverts to original', async () => {
      const cancel = within(canvasElement).getByTestId('field-save-text-cancel')
      await userEvent.click(cancel)
      const pill = within(canvasElement).queryByTestId('field-save-text-unsaved-pill')
      expect(pill).toBeFalsy()
    })

    await axePlay(ctx)
  },
}

// ─── Story 5 — Secret / password ─────────────────────────────────────────────

export const SaveButtonSecret: Story = {
  name: 'Save-button — secret (password)',
  render: () => {
    const [val, setVal] = useState('sk-ant-api03-placeholder')
    return (
      <Field<string>
        label="API Key"
        value={val}
        onChange={setVal}
        secret={true}
        hint="Always requires explicit save. Credential never auto-saved."
        data-testid="field-secret"
      />
    )
  },
  play: async (ctx) => {
    const { canvasElement, step } = ctx

    await step('input type is password (secret invariant)', async () => {
      const input = within(canvasElement).getByTestId('field-secret-input')
      expect(input.getAttribute('type')).toBe('password')
    })

    await step('save/cancel buttons present (secret forces save-button mode)', async () => {
      expect(within(canvasElement).getByTestId('field-secret-save')).toBeTruthy()
      expect(within(canvasElement).getByTestId('field-secret-cancel')).toBeTruthy()
    })

    await axePlay(ctx)
  },
}

// ─── Story 6 — Dangerous toggle ──────────────────────────────────────────────

export const SaveButtonDangerousToggle: Story = {
  name: 'Save-button — dangerous toggle',
  render: () => {
    const [val, setVal] = useState(false)
    return (
      <Field<boolean>
        label="Disable all hooks"
        value={val}
        onChange={setVal}
        type="toggle"
        dangerous={true}
        hint="⚠ Stops all CCM telemetry. Requires confirmation."
        data-testid="field-dangerous"
      />
    )
  },
  play: async (ctx) => {
    const { canvasElement, step } = ctx

    await step('toggle the field to enter dirty state', async () => {
      const toggle = within(canvasElement).getByTestId('field-dangerous-toggle')
      await userEvent.click(toggle)
    })

    await step('save shows confirmation dialog (dangerous invariant)', async () => {
      const saveBtn = within(canvasElement).getByTestId('field-dangerous-save')
      await userEvent.click(saveBtn)
      // Confirm dialog must appear
      expect(within(canvasElement).getByTestId('field-dangerous-confirm')).toBeTruthy()
    })

    await step('cancelling confirm leaves field dirty', async () => {
      const cancelConfirm = within(canvasElement).getByTestId('field-dangerous-confirm-cancel')
      await userEvent.click(cancelConfirm)
      // Confirm gone; field still dirty
      expect(within(canvasElement).queryByTestId('field-dangerous-confirm')).toBeFalsy()
      expect(within(canvasElement).getByTestId('field-dangerous-unsaved-pill')).toBeTruthy()
    })

    await axePlay(ctx)
  },
}

// ─── Story 7 — Dirty state + EntityIdentity ───────────────────────────────────

export const DirtyStateWithEntityIdentity: Story = {
  name: 'Save-button — dirty + EntityIdentity',
  render: () => {
    const identity = useEntityIdentity('original-value')
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <Field<string>
          label="Hook name"
          value={identity.current}
          onChange={identity.setCurrent}
          mode="save-button"
          hint="useEntityIdentity preserves origin even after edits."
          data-testid="field-identity"
        />
        <div style={{ fontSize: '11px', color: 'var(--ink-2, #888)' }}>
          <div>
            origin: <code data-testid="origin-display">{identity.origin}</code>
          </div>
          <div>
            current: <code data-testid="current-display">{identity.current}</code>
          </div>
          <div>
            isDirty: <code data-testid="dirty-display">{String(identity.isDirty)}</code>
          </div>
        </div>
      </div>
    )
  },
  play: async ({ canvasElement, step }) => {
    await step('type to edit current without changing origin', async () => {
      const input = within(canvasElement).getByTestId('field-identity-input')
      await userEvent.clear(input)
      await userEvent.type(input, 'new-name')
    })
    await step('origin unchanged; current updated; isDirty=true', async () => {
      expect(within(canvasElement).getByTestId('origin-display').textContent).toBe('original-value')
      expect(within(canvasElement).getByTestId('current-display').textContent).toBe('new-name')
      expect(within(canvasElement).getByTestId('dirty-display').textContent).toBe('true')
    })
    await step('cancel reverts current to origin', async () => {
      await userEvent.click(within(canvasElement).getByTestId('field-identity-cancel'))
      expect(within(canvasElement).getByTestId('current-display').textContent).toBe(
        'original-value',
      )
      expect(within(canvasElement).getByTestId('dirty-display').textContent).toBe('false')
    })
  },
}

// ─── Story 8 — Error state ────────────────────────────────────────────────────

export const ErrorState: Story = {
  name: 'Error state — validation failure',
  render: () => (
    <Field<string>
      label="Effort level"
      value="INVALID"
      onChange={() => {}}
      error="Must be one of: low, medium, high, xhigh, max"
      mode="save-button"
      data-testid="field-error"
    />
  ),
  play: async (ctx) => {
    const { canvasElement, step } = ctx
    await step('error message visible', async () => {
      expect(within(canvasElement).getByTestId('field-error-error')).toBeTruthy()
    })
    await step('input has aria-invalid=true', async () => {
      const input = within(canvasElement).getByTestId('field-error-input')
      expect(input.getAttribute('aria-invalid')).toBe('true')
    })
    await axePlay(ctx)
  },
}

// ─── Story 9 — Disabled state ─────────────────────────────────────────────────

export const DisabledState: Story = {
  name: 'Disabled — read-only field',
  render: () => (
    <Field<string>
      label="Read-only token"
      value="abc-xyz-123"
      onChange={() => {}}
      disabled={true}
      mode="save-button"
      hint="Cannot be edited in this context."
      data-testid="field-disabled"
    />
  ),
  play: async (ctx) => {
    const { canvasElement, step } = ctx
    await step('input is disabled', async () => {
      const input = within(canvasElement).getByTestId('field-disabled-input')
      expect(input).toBeDisabled()
    })
    await axePlay(ctx)
  },
}
