import { defineConfig, devices } from '@playwright/test'

/**
 * Sprint 9 Hook Manager UI E2E — T9-7.
 *
 * Boots Vite dev (5173) + runs only `sprint9-hook-manager.spec.ts`.
 * Tests /hooks route: Library, Active list, Viewer, Install flow, Drift banner, Sync.
 *
 * Usage:  bun run test:e2e:sprint9
 *
 * Kept separate from sprint8E config — each sprint is independently runnable.
 * This suite requires Sprint 9 BE+FE implementations complete (T9-1 through T9-6).
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: ['**/sprint9-hook-manager.spec.ts'],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: 1,

  reporter: [['list']],

  use: {
    // Use PLAYWRIGHT_BASE_URL env if set; default to 5176 (isolated sprint9 test port,
    // avoids conflict with user's dev servers on 5173/5174). Cleared Vite cache 2026-05-03.
    baseURL: process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:5176',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [{ name: 'chromium-sprint9', use: { ...devices['Desktop Chrome'] } }],

  webServer: {
    command: 'bun run dev --port 5176',
    url: 'http://localhost:5176',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
})
