import { defineConfig, devices } from '@playwright/test'

/**
 * Sprint 13B Provider Profile UI E2E — T13B-6.
 *
 * Boots Vite dev (5180) + runs sprint13b-providers.spec.ts.
 * Tests /settings/providers: list, wizard, import, activate, delete.
 *
 * Usage:  bun run test:e2e:sprint13b
 *
 * Port 5180: dedicated sprint13b port — avoids HMR conflict
 * (per sprint9/10/11/12/13b lesson: each sprint gets its own port).
 * Requires Sprint 13B BE+FE+CLI implementations complete (T13B-1 through T13B-5).
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: ['**/sprint13b-providers.spec.ts'],
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: 1,

  reporter: [['list']],

  use: {
    baseURL: process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:5180',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [{ name: 'chromium-sprint13b', use: { ...devices['Desktop Chrome'] } }],

  webServer: {
    command: 'bun run dev --port 5180',
    url: 'http://localhost:5180',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
})
