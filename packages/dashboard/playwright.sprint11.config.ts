import { defineConfig, devices } from '@playwright/test'

/**
 * Sprint 11 Settings Screens E2E — T11-6.
 *
 * Boots Vite dev (5178) + runs both sprint11 specs:
 *   - sprint11-api-auth.spec.ts (Screen 10a: API & Auth)
 *   - sprint11-model-config.spec.ts (Screen 10b: Model Configuration)
 *
 * Usage:  bun run test:e2e:sprint11
 *
 * Port 5178: dedicated sprint11 port — avoids dual-server HMR conflict
 * (per sprint9/sprint10 finding: each sprint gets its own port).
 * Vite deps cache cleared before running if compilation errors occur.
 *
 * Requires Sprint 11 BE+FE implementations complete (T11-1 through T11-5).
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: ['**/sprint11-*.spec.ts'],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: 1,

  reporter: [['list']],

  use: {
    baseURL: process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:5178',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [{ name: 'chromium-sprint11', use: { ...devices['Desktop Chrome'] } }],

  webServer: {
    command: 'bun run dev --port 5178',
    url: 'http://localhost:5178',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
})
