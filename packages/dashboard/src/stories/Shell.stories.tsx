import type { Meta, StoryObj } from '@storybook/react'
import { Shell } from '../Shell'
import { Placeholder } from '../pages/Placeholder'

const meta: Meta<typeof Shell> = {
  title: 'Layout/Shell',
  component: Shell,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'CCM application shell — 220px nav + 40px titlebar + 24px statusbar. ' +
          'Tokens ported verbatim from template/tokens.css.',
      },
    },
  },
}

export default meta
type Story = StoryObj<typeof Shell>

/** Default shell with Dashboard placeholder — verifies full token application */
export const Default: Story = {
  args: {
    search: 'session: implement-auth',
  },
  render: (args) => (
    <Shell {...args}>
      <Placeholder title="Dashboard" screenId="S01" />
    </Shell>
  ),
}

/** Shell with an active Sessions route to show live badge */
export const SessionsActive: Story = {
  render: () => (
    <Shell search="session: live-coding">
      <Placeholder title="Sessions" screenId="S02" />
    </Shell>
  ),
}

/** Shell showing custom status bar content */
export const CustomStatusBar: Story = {
  render: () => (
    <Shell
      statusRight={
        <>
          <span style={{ color: 'var(--warn)' }}>⚠ rate limit approaching</span>
          <span>v0.1.0-dev</span>
        </>
      }
    >
      <Placeholder title="Analytics" screenId="S11" />
    </Shell>
  ),
}
