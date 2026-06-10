import { defineConfig, devices } from '@playwright/test'

/**
 * Sprint 7 happy-path E2E config.
 *
 * Boots Vite dev (5173) + runs only `sprint7-happy-path.spec.ts`.
 * The spec itself spawns a real `ccm serve` subprocess in a tmpdir + asserts
 * the closing-the-loop flow (hook POST → SSE → dashboard renders).
 *
 * Usage: `bun run test:e2e:sprint7` — explicit, opt-in.
 *
 * Kept separate from default `test:e2e` (smoke.spec.ts) because:
 *   - sprint7 spec is slow (boots ccm serve subprocess in tmpdir per test)
 *   - Real subprocess management can be flaky in CI; default smoke must stay fast/reliable
 *   - Architect runs sprint7 explicitly during sprint review, not on every PR
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: ['**/sprint7-happy-path.spec.ts'],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false, // serial — each test boots its own ccm server subprocess
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: 1, // single worker to avoid port collisions on ccm server subprocess

  reporter: [['list']],

  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'chromium-sprint7',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  webServer: {
    command: 'bun run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
})
