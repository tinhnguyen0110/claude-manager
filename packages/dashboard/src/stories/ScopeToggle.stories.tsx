/**
 * ScopeToggle stories — Sprint 6 / T35.
 * T33 ✅ — real ScopeToggle component imported.
 *
 * 5 stories: user/project/local scope + conflict modal + interactive switching.
 */

import type { Meta, StoryObj } from '@storybook/react'
import { expect, userEvent, within } from '@storybook/test'
import React, { useState } from 'react'
import { ScopeToggle, type Scope } from '../components/ScopeToggle'
import { axePlay } from './_axe-helper'

const meta: Meta<typeof ScopeToggle> = {
  title: 'Components/ScopeToggle',
  component: ScopeToggle,
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <div
        style={{
          padding: '24px',
          maxWidth: '500px',
          background: 'var(--bg-1, #111)',
          color: 'var(--ink-0, #fff)',
          minHeight: '100vh',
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
          'Three-way scope selector (`user` / `project` / `local`). ' +
          "Shows conflict warning modal when promoting/demoting would override another scope's value. " +
          'Uses `user` as canonical scope (per spec §7).',
      },
    },
  },
}
export default meta
type Story = StoryObj<typeof ScopeToggle>

export const UserScope: Story = {
  name: 'User scope selected',
  args: {
    value: 'user',
    onChange: () => {},
    'data-testid': 'st',
  },
  play: async (ctx) => {
    const btn = within(ctx.canvasElement).getByTestId('st-user')
    expect(btn.getAttribute('aria-pressed')).toBe('true')
    await axePlay(ctx)
  },
}

export const ProjectScope: Story = {
  name: 'Project scope selected',
  args: { value: 'project', onChange: () => {}, 'data-testid': 'st' },
  play: axePlay,
}

export const LocalScope: Story = {
  name: 'Local scope selected',
  args: { value: 'local', onChange: () => {}, 'data-testid': 'st' },
  play: axePlay,
}

export const PromoteWithConflictModal: Story = {
  name: 'Promote — conflict modal',
  render: () => {
    const [scope, setScope] = useState<Scope>('user')
    const [showConflict, setShowConflict] = useState(false)
    return (
      <>
        <ScopeToggle
          value={scope}
          onChange={setScope}
          onPromote={() => setShowConflict(true)}
          scopeValues={{ user: 'claude-opus-4-5', project: 'claude-sonnet-4-5' }}
          data-testid="st"
        />
        {showConflict && (
          <div
            data-testid="scope-conflict-modal"
            role="alertdialog"
            aria-label="Scope conflict"
            style={{
              marginTop: '12px',
              padding: '12px',
              border: '1px solid var(--warn, #f59e0b)',
              borderRadius: '6px',
            }}
          >
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--warn, #f59e0b)' }}>
              ⚠ Conflict on `model`: project value will override user value.
            </p>
            <div style={{ marginTop: '8px', display: 'flex', gap: '8px' }}>
              <button
                data-testid="scope-conflict-confirm"
                onClick={() => setShowConflict(false)}
                style={{
                  padding: '4px 12px',
                  background: 'var(--accent)',
                  border: 'none',
                  borderRadius: '4px',
                  color: '#fff',
                  cursor: 'pointer',
                }}
              >
                Confirm
              </button>
              <button
                data-testid="scope-conflict-cancel"
                onClick={() => setShowConflict(false)}
                style={{
                  padding: '4px 12px',
                  background: 'transparent',
                  border: '1px solid var(--border)',
                  borderRadius: '4px',
                  color: 'inherit',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </>
    )
  },
  play: async ({ canvasElement, step }) => {
    await step('conflict modal shown', async () => {
      expect(within(canvasElement).getByTestId('scope-conflict-modal')).toBeTruthy()
    })
    await step('dismiss modal via cancel', async () => {
      await userEvent.click(within(canvasElement).getByTestId('scope-conflict-cancel'))
      expect(within(canvasElement).queryByTestId('scope-conflict-modal')).toBeFalsy()
    })
  },
}

export const InteractiveSwitching: Story = {
  name: 'Interactive — scope switching',
  render: () => {
    const [scope, setScope] = useState<Scope>('user')
    return (
      <div>
        <ScopeToggle value={scope} onChange={setScope} data-testid="st" />
        <p
          data-testid="active-scope"
          style={{ marginTop: '12px', fontSize: '12px', color: 'var(--ink-2)' }}
        >
          Active: <strong>{scope}</strong>
        </p>
      </div>
    )
  },
  play: async ({ canvasElement, step }) => {
    await step('switch to project', async () => {
      await userEvent.click(within(canvasElement).getByTestId('st-project'))
      expect(within(canvasElement).getByTestId('active-scope').textContent).toContain('project')
    })
    await step('switch to local', async () => {
      await userEvent.click(within(canvasElement).getByTestId('st-local'))
      expect(within(canvasElement).getByTestId('active-scope').textContent).toContain('local')
    })
  },
}
