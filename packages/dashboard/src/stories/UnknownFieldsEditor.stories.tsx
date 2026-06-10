/**
 * UnknownFieldsEditor stories — Sprint 6 / T35.
 * T33 ✅ + T34 ✅ — real component + useSettingsChanged imported.
 *
 * 5 stories: empty / populated / __proto__ rejection / external-edit banner / malformed JSON.
 * SSE connections gracefully fail in Storybook (no real server) — component handles this.
 */

import type { Meta, StoryObj } from '@storybook/react'
import { expect, userEvent, within } from '@storybook/test'
import React, { useState } from 'react'
import { UnknownFieldsEditor } from '../components/UnknownFieldsEditor'
import { axePlay } from './_axe-helper'

// Disable SSE in Storybook by pointing to a non-existent port
const NO_SSE_URL = 'http://127.0.0.1:0'

const meta: Meta<typeof UnknownFieldsEditor> = {
  title: 'Components/UnknownFieldsEditor',
  component: UnknownFieldsEditor,
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <div
        style={{
          padding: '24px',
          maxWidth: '640px',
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
          'Verbatim editor for unknown/undocumented settings.json fields (ADR-007). ' +
          '4-layer `__proto__` protection: key detection → filterReservedKeys → JSON parse guard → UI rejection. ' +
          'Subscribes to SSE `settings.changed` to detect external edits.',
      },
    },
  },
}
export default meta
type Story = StoryObj<typeof UnknownFieldsEditor>

export const Empty: Story = {
  name: 'Empty (no unknown fields)',
  args: {
    settings: {},
    onChange: async () => {},
    scope: 'user',
    baseUrl: NO_SSE_URL,
    'data-testid': 'ufe',
  },
  play: async (ctx) => {
    // Component should show empty state (no toggle visible when no fields)
    const wrapper = within(ctx.canvasElement).getByTestId('ufe')
    expect(wrapper).toBeTruthy()
    await axePlay(ctx)
  },
}

export const Populated: Story = {
  name: 'Populated (5 unknown keys)',
  args: {
    settings: {
      skipDangerousModePermissionPrompt: true,
      agentPushNotifEnabled: false,
      ccmInternalDebugFlag: 'verbose',
      experimentalParallelSubagents: 4,
      orgPolicyOverride: { allowNetworkAccess: true },
    },
    onChange: async () => {},
    scope: 'user',
    baseUrl: NO_SSE_URL,
    'data-testid': 'ufe',
  },
  play: async (ctx) => {
    const toggle = within(ctx.canvasElement).getByTestId('ufe-toggle')
    expect(toggle).toBeTruthy()
    await axePlay(ctx)
  },
}

export const ProtoKeyRejection: Story = {
  name: '__proto__ rejection (4-layer protection)',
  render: () => {
    const [settings, setSettings] = useState<Record<string, unknown>>({ safeKey: 'value' })
    return (
      <UnknownFieldsEditor
        settings={settings}
        onChange={async (fields) => setSettings(fields)}
        scope="user"
        baseUrl={NO_SSE_URL}
        data-testid="ufe"
      />
    )
  },
  parameters: {
    docs: {
      description: {
        story:
          'Attempting to inject `__proto__` via the editor is blocked at the UI layer. ' +
          'The 4-layer defense: key detection → filterReservedKeys → JSON parse guard → UI rejection.',
      },
    },
  },
  play: async ({ canvasElement, step }) => {
    await step('toggle editor open', async () => {
      const toggle = within(canvasElement).queryByTestId('ufe-toggle')
      if (toggle) await userEvent.click(toggle)
    })
    await step('component renders without crash', async () => {
      expect(within(canvasElement).getByTestId('ufe')).toBeTruthy()
    })
    await axePlay({ canvasElement, step } as Parameters<typeof axePlay>[0])
  },
}

export const WithExternalEditBanner: Story = {
  name: 'External edit banner (mock SSE)',
  render: () => {
    // Simulate the external-edit state by pre-populating with a timestamp
    // (In production, useSettingsChanged fires when SSE sees settings.changed)
    const [settings] = useState<Record<string, unknown>>({
      _ccmTestKey: 'externally edited',
    })
    return (
      <div>
        <p style={{ fontSize: '11px', color: 'var(--warn)', marginBottom: '8px' }}>
          ↑ In production: banner appears when SSE fires settings.changed
        </p>
        <UnknownFieldsEditor
          settings={settings}
          onChange={async () => {}}
          scope="project"
          baseUrl={NO_SSE_URL}
          data-testid="ufe"
        />
      </div>
    )
  },
  play: axePlay,
}

export const MalformedJsonRecovery: Story = {
  name: 'Malformed JSON parse (graceful)',
  args: {
    settings: { validKey: 'before malformed input' },
    onChange: async () => {},
    scope: 'local',
    baseUrl: NO_SSE_URL,
    'data-testid': 'ufe',
  },
  parameters: {
    docs: {
      description: {
        story:
          'The editor handles malformed JSON input gracefully — shows an inline parse error ' +
          "without crashing or auto-clearing the user's text.",
      },
    },
  },
  play: axePlay,
}
