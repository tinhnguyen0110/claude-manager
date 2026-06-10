import { defineConfig, devices } from '@playwright/test'

/**
 * Sprint 12 Feature Flags E2E — T12-3.
 *
 * Boots Vite dev (5179) + runs sprint12-feature-flags.spec.ts.
 * Tests /settings/feature-flags: sections, TOC, field types, dangerous toggles.
 *
 * Usage:  bun run test:e2e:sprint12
 *
 * Port 5179: dedicated sprint12 port — avoids HMR conflict
 * (per sprint9/10/11 lesson: each sprint gets its own port).
 * Requires Sprint 12 BE+FE implementations complete (T12-1 + T12-2).
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: ['**/sprint12-feature-flags.spec.ts'],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: 1,

  reporter: [['list']],

  use: {
    baseURL: process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:5179',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [{ name: 'chromium-sprint12', use: { ...devices['Desktop Chrome'] } }],

  webServer: {
    command: 'bun run dev --port 5179',
    url: 'http://localhost:5179',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
})
