/**
 * JsonPreview stories — Sprint 6 / T35.
 * T33 ✅ — real JsonPreview component imported.
 *
 * 6 stories: empty / simple / nested / 10KB+ / circular ref / maxLines truncation.
 */

import type { Meta, StoryObj } from '@storybook/react'
import { expect, within } from '@storybook/test'
import React from 'react'
import { JsonPreview } from '../components/JsonPreview'
import { axePlay } from './_axe-helper'

const meta: Meta<typeof JsonPreview> = {
  title: 'Components/JsonPreview',
  component: JsonPreview,
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <div
        style={{
          padding: '24px',
          maxWidth: '700px',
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
          'Read-only JSON viewer. Handles circular references via `[Circular]` sentinel. ' +
          'Truncates at `maxLines` (default 100) with expand button.',
      },
    },
  },
}
export default meta
type Story = StoryObj<typeof JsonPreview>

export const EmptyObject: Story = {
  name: 'Empty object {}',
  args: { value: {}, title: 'Settings (nothing configured)', 'data-testid': 'jp' },
  play: async (ctx) => {
    const code = within(ctx.canvasElement).getByTestId('jp-code')
    expect(code.textContent?.trim()).toBe('{}')
    await axePlay(ctx)
  },
}

export const SimpleObject: Story = {
  name: 'Simple object',
  args: {
    value: { model: 'claude-sonnet-4-5', theme: 'dark', fastMode: true },
    title: 'Current settings',
    'data-testid': 'jp',
  },
  play: axePlay,
}

export const NestedObject: Story = {
  name: 'Nested object',
  args: {
    value: {
      model: 'claude-sonnet-4-5',
      env: { ANTHROPIC_API_KEY: 'sk-***' },
      hooks: { PreToolUse: [{ matcher: '.*', hooks: [{ type: 'command', __ccm: true }] }] },
      attribution: { coAuthoredBy: true, coAuthorName: 'Claude' },
    },
    title: 'Settings with nested objects',
    'data-testid': 'jp',
  },
  play: axePlay,
}

export const LargeObject: Story = {
  name: 'Large object (10KB+ → truncated)',
  args: {
    value: Object.fromEntries(
      Array.from({ length: 200 }, (_, i) => [
        `key_${String(i).padStart(3, '0')}`,
        `value-${'x'.repeat(60)}-${i}`,
      ]),
    ),
    maxLines: 30,
    title: 'Large settings (truncated at 30 lines)',
    'data-testid': 'jp',
  },
  play: async (ctx) => {
    // Should show expand button when truncated
    const showFull = within(ctx.canvasElement).queryByTestId('jp-show-full')
    expect(showFull).toBeTruthy()
    await axePlay(ctx)
  },
}

export const CircularReference: Story = {
  name: 'Circular reference (safe)',
  render: () => {
    const obj: Record<string, unknown> = { name: 'self-referential' }
    obj['self'] = obj
    return <JsonPreview value={obj} title="Object with circular ref" data-testid="jp" />
  },
  play: async (ctx) => {
    const code = within(ctx.canvasElement).getByTestId('jp-code')
    expect(code.textContent).toContain('[Circular]')
    await axePlay(ctx)
  },
}

export const MaxLinesTruncation: Story = {
  name: 'maxLines truncation + expand',
  args: {
    value: Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`k${i}`, i])),
    maxLines: 5,
    title: 'Only first 5 lines shown',
    'data-testid': 'jp',
  },
  play: async (ctx) => {
    expect(within(ctx.canvasElement).queryByTestId('jp-show-full')).toBeTruthy()
    await axePlay(ctx)
  },
}
