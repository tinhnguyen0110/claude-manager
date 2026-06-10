import { defineConfig, devices } from '@playwright/test'

/**
 * Sprint 8 polish E2E — T_45.
 *
 * Boots Vite dev (5173) + runs only `sprint8-polish.spec.ts`.
 * The spec spawns a real `ccm serve` subprocess in a tmpdir + asserts
 * the F1/F2/F3 fixes from T_42 land end-to-end through Chromium.
 *
 * Usage:  bun run test:e2e:sprint8
 *
 * Kept separate from the default `test:e2e` (smoke) and `test:e2e:sprint7`
 * because each suite spawns its own ccm-server subprocess; we keep them
 * independent so a failure in one doesn't cascade into the other.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: ['**/sprint8-polish.spec.ts'],
  timeout: 60_000,
  expect: { timeout: 10_000 },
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

  projects: [{ name: 'chromium-sprint8', use: { ...devices['Desktop Chrome'] } }],

  webServer: {
    command: 'bun run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
})
