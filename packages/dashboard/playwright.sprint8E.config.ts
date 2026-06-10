import { defineConfig, devices } from '@playwright/test'

/**
 * Sprint 8E cutover E2E — T8E-5.
 *
 * Boots Vite dev (5173) + runs only `sprint8E-cutover.spec.ts`.
 * The spec verifies the full cutover: dashboard rewired to /api/tracing/*,
 * legacy /api/sessions/* routes deleted, real JSONL dogfood flow.
 *
 * Usage:  bun run test:e2e:sprint8E
 *
 * Kept separate from sprint8 config — each suite is independently runnable;
 * this one requires Sprint 8E BE+FE implementations to be complete.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: ['**/sprint8E-cutover.spec.ts'],
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: 1,

  reporter: [['list']],

  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [{ name: 'chromium-sprint8E', use: { ...devices['Desktop Chrome'] } }],

  webServer: {
    command: 'bun run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
})
