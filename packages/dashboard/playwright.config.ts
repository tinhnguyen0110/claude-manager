import { defineConfig, devices } from '@playwright/test'

/**
 * CCM Dashboard — Playwright E2E configuration.
 * Sprint 1: smoke test only (dashboard boots, app-shell visible, no a11y critical violations).
 * Real user-journey E2E tests land in Sprint 6+.
 */
export default defineConfig({
  testDir: './e2e',
  // Separate-config specs excluded from default `test:e2e` run:
  //   storybook-stories.spec.ts → needs Storybook on port 6006 (playwright.storybook.config.ts)
  //   sprint7-happy-path.spec.ts → needs real ccm serve subprocess (playwright.sprint7.config.ts)
  //   sprint8-polish.spec.ts → same — Sprint 8 / T_45 (playwright.sprint8.config.ts)
  // Separate-config specs excluded from default `test:e2e` run.
  // Each sprint spec uses its own Playwright config + dedicated Vite port:
  //   sprint8E → playwright.sprint8E.config.ts (port 5173 default, reuseExisting)
  //   sprint9  → playwright.sprint9.config.ts  (port 5176)
  //   sprint10 → playwright.sprint10.config.ts (port 5177)
  //   sprint11 → playwright.sprint11.config.ts (port 5178)
  //   sprint12 → playwright.sprint12.config.ts (port 5179)
  //   sprint13b → playwright.sprint13b.config.ts (port 5180)
  // Sprint 15A added them here (T15A-4): running sprint specs under default config
  // would fail because their bootCcmServer() subprocesses are not started.
  testIgnore: [
    '**/storybook-stories.spec.ts',
    '**/sprint7-happy-path.spec.ts',
    '**/sprint8-polish.spec.ts',
    '**/sprint8E-cutover.spec.ts',
    '**/sprint9-hook-manager.spec.ts',
    '**/sprint10-hook-builder.spec.ts',
    '**/sprint11-*.spec.ts',
    '**/sprint12-feature-flags.spec.ts',
    '**/sprint13b-providers.spec.ts',
  ],
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: process.env['CI'] ? 1 : undefined,

  reporter: [['list'], ['json', { outputFile: 'playwright-results.json' }]],

  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  // Spin up Vite dev server before tests run.
  // Playwright kills it automatically when tests finish.
  webServer: {
    command: 'bun run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env['CI'],
    timeout: 30_000,
  },
})
