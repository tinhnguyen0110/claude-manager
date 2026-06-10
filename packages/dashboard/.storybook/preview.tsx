import type { Preview } from '@storybook/react'
import { BrowserRouter } from 'react-router-dom'
import '../src/styles/globals.css'

const preview: Preview = {
  parameters: {
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
    backgrounds: {
      default: 'canvas',
      values: [
        { name: 'canvas', value: '#0b0d10' },
        { name: 'shell', value: '#111418' },
      ],
    },
    layout: 'fullscreen',
  },
  decorators: [
    (Story) => (
      <div style={{ height: '100vh', background: '#0b0d10' }}>
        <BrowserRouter>
          <Story />
        </BrowserRouter>
      </div>
    ),
  ],
}

export default preview
