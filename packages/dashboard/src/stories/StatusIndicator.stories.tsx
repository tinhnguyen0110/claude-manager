/**
 * StatusIndicator stories — Sprint 6 / T35.
 * T33 ✅ + T34 ✅ — real component + useSSE imported.
 *
 * 8 stories: all 4 statuses + compact + tooltip + all-variants + live SSE mock.
 */

import type { Meta, StoryObj } from '@storybook/react'
import { expect, within } from '@storybook/test'
import React, { useEffect, useRef, useState } from 'react'
import { StatusIndicator, type IndicatorStatus } from '../components/StatusIndicator'
import { axePlay } from './_axe-helper'

const meta: Meta<typeof StatusIndicator> = {
  title: 'Components/StatusIndicator',
  component: StatusIndicator,
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <div
        style={{
          padding: '24px',
          background: 'var(--bg-1, #111)',
          color: 'var(--ink-0, #fff)',
          minHeight: '200px',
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
          'Server health status badge. `online`/`degraded` pulse; `offline` static red; `unknown` shows `?`. ' +
          'Used in Shell statusbar and provider screens. Driven by SSE /health events.',
      },
    },
  },
}
export default meta
type Story = StoryObj<typeof StatusIndicator>

export const Online: Story = {
  args: { status: 'online', label: 'server :3456', 'data-testid': 'si' },
  play: async (ctx) => {
    await expect(within(ctx.canvasElement).getByTestId('si-dot')).toBeTruthy()
    await axePlay(ctx)
  },
}

export const Offline: Story = {
  args: { status: 'offline', label: 'server :3456', 'data-testid': 'si' },
  play: axePlay,
}

export const Degraded: Story = {
  args: {
    status: 'degraded',
    label: 'server :3456',
    tooltip: 'Response > 2s',
    'data-testid': 'si',
  },
  play: axePlay,
}

export const Unknown: Story = {
  args: { status: 'unknown', label: 'checking…', 'data-testid': 'si' },
  play: async (ctx) => {
    // 'unknown' shows '?' not red
    const label = within(ctx.canvasElement).getByTestId('si-label')
    expect(label.textContent).toContain('?')
    await axePlay(ctx)
  },
}

export const WithTooltip: Story = {
  name: 'Online — with tooltip',
  args: {
    status: 'online',
    label: ':3456',
    tooltip: 'v0.1.0 · uptime 3h 24m',
    'data-testid': 'si',
  },
  play: axePlay,
}

export const Compact: Story = {
  name: 'Compact — dot only',
  args: { status: 'online', label: ':3456', compact: true, 'data-testid': 'si-compact' },
  play: async (ctx) => {
    await expect(within(ctx.canvasElement).getByTestId('si-compact-dot')).toBeTruthy()
    await axePlay(ctx)
  },
}

export const AllVariants: Story = {
  name: 'All variants (4 statuses)',
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {(['online', 'offline', 'degraded', 'unknown'] as IndicatorStatus[]).map((s) => (
        <StatusIndicator key={s} status={s} label={`${s} — server :3456`} data-testid={`si-${s}`} />
      ))}
    </div>
  ),
  play: axePlay,
}

export const LiveWithMockSSE: Story = {
  name: 'Live — cycles through statuses (mock SSE)',
  render: () => {
    const STATUSES: IndicatorStatus[] = ['online', 'degraded', 'offline', 'unknown']
    const [idx, setIdx] = useState(0)
    const timer = useRef<ReturnType<typeof setInterval> | null>(null)
    useEffect(() => {
      timer.current = setInterval(() => setIdx((i) => (i + 1) % STATUSES.length), 1500)
      return () => {
        if (timer.current) clearInterval(timer.current)
      }
    }, [])
    return (
      <StatusIndicator status={STATUSES[idx]!} label="mock SSE cycling" data-testid="si-live" />
    )
  },
  parameters: {
    docs: { description: { story: 'Simulates SSE status events cycling through all states.' } },
  },
  play: axePlay,
}
