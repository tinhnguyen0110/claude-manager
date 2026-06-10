import { defineConfig, devices } from '@playwright/test'

/**
 * Sprint 10 Hook Builder E2E — T10-7.
 *
 * Boots Vite dev (5177) + runs only `sprint10-hook-builder.spec.ts`.
 * Tests /hooks/builder route: wizard, Monaco editor, validate (bash -n), save flow.
 *
 * Usage:  bun run test:e2e:sprint10
 *
 * Port 5177: dedicated sprint10 port — avoids dual-server HMR conflict with
 * existing dev servers on 5173/5174/5175/5176 (per sprint9 finding, 2026-05-03).
 * Vite deps cache cleared before running if compilation errors occur.
 *
 * Requires Sprint 10 BE+FE implementations complete (T10-1 through T10-6).
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: ['**/sprint10-hook-builder.spec.ts'],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: 1,

  reporter: [['list']],

  use: {
    baseURL: process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:5177',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [{ name: 'chromium-sprint10', use: { ...devices['Desktop Chrome'] } }],

  webServer: {
    command: 'bun run dev --port 5177',
    url: 'http://localhost:5177',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
})
