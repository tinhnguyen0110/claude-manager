import type { Config } from 'tailwindcss'

/** CCM design tokens — ported verbatim from template/tokens.css */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}', './.storybook/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        /* Surfaces — graphite, cool undertone */
        bg: {
          0: '#0b0d10', // canvas
          1: '#111418', // app shell
          2: '#161a1f', // panels
          3: '#1c2127', // raised cards
          4: '#232930', // hover
          5: '#2b323a', // active / borders strong
        },
        /* Borders */
        border: {
          DEFAULT: '#20262d',
          strong: '#2c333b',
          soft: '#181c21',
        },
        /* Ink */
        ink: {
          0: '#f4f6f8', // primary text
          1: '#c7cdd4', // secondary
          2: '#8a929c', // tertiary / labels
          3: '#5b626b', // muted / metadata
          4: '#3d434b', // placeholder
        },
        /* Accent — Anthropic warm clay */
        accent: {
          DEFAULT: '#d97757',
          soft: '#d9775722',
          line: '#d9775744',
          deep: '#b85a3d',
        },
        /* Semantic */
        ok: {
          DEFAULT: '#6cc070',
          soft: '#6cc07020',
        },
        warn: {
          DEFAULT: '#e0a458',
          soft: '#e0a45820',
        },
        err: {
          DEFAULT: '#e06c75',
          soft: '#e06c7520',
        },
        info: {
          DEFAULT: '#6ba3d6',
          soft: '#6ba3d620',
        },
        /* Tool/event colors */
        tool: {
          bash: '#b08fe0',
          edit: '#6ba3d6',
          read: '#7fb685',
          task: '#e0a458',
          glob: '#c97daa',
          web: '#6cc0b8',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'SF Mono', 'ui-monospace', 'Menlo', 'monospace'],
        display: ['Inter', 'sans-serif'],
      },
      borderRadius: {
        r1: '3px', // tight
        r2: '5px',
        r3: '7px',
        r4: '10px',
      },
      boxShadow: {
        sh1: '0 1px 0 rgba(255,255,255,.02) inset, 0 1px 2px rgba(0,0,0,.3)',
        sh2: '0 4px 12px rgba(0,0,0,.35)',
      },
      fontSize: {
        '10.5': ['10.5px', { lineHeight: '1.45' }],
        '11.5': ['11.5px', { lineHeight: '1.45' }],
        '12.5': ['12.5px', { lineHeight: '1.45' }],
      },
      keyframes: {
        pulse: {
          '0%': { boxShadow: '0 0 0 0 rgba(108,192,112,.5)' },
          '100%': { boxShadow: '0 0 0 8px rgba(108,192,112,0)' },
        },
      },
      animation: {
        pulse: 'pulse 1.6s infinite',
      },
    },
  },
  plugins: [],
} satisfies Config
