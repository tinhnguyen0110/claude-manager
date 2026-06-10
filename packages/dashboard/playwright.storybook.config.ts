import { defineConfig, devices } from '@playwright/test'

/**
 * Storybook visual regression + axe a11y config.
 *
 * Boots Storybook on port 6006 + runs only `storybook-stories.spec.ts`.
 * Visual baselines live under `test/visual-baselines/`.
 *
 * Usage:
 *   `bun run test:e2e:storybook`              — run against current baselines
 *   `bun run test:e2e:storybook -- --update-snapshots` — capture new baselines
 *
 * Kept separate from the default `test:e2e` (smoke.spec.ts) because Storybook
 * is slow to boot and visual snapshots churn on font-rendering pixel diffs —
 * not appropriate for every PR. Run at release time or when primitives change.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: ['**/storybook-stories.spec.ts'],
  timeout: 60_000,
  expect: {
    timeout: 10_000,
    toHaveScreenshot: {
      // Tolerate font-rendering pixel diffs (1-2px); flag layout shifts.
      maxDiffPixelRatio: 0.02,
    },
  },
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: process.env['CI'] ? 1 : undefined,

  reporter: [['list']],

  use: {
    baseURL: 'http://localhost:6006',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'chromium-storybook',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  // Boot Storybook before tests; reuse existing if running locally.
  webServer: {
    command: 'bun run storybook',
    url: 'http://localhost:6006',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
})
