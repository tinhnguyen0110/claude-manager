/**
 * Vitest config for real-server contract tests.
 *
 * Runs the same *.contract.test.ts files as vitest.contract.config.ts,
 * but against the real Hono server instead of the Prism mock.
 *
 * ─── TWO-TARGET STRATEGY ─────────────────────────────────────────────────────
 * Keep BOTH configs permanently:
 *
 *   test:contract     (vitest.contract.config.ts)   → Prism mock, spec-shape
 *   test:realserver   (this file)                   → real server, behaviour
 *
 * Rule of thumb:
 *   Prism   → validates request/response SHAPES match OpenAPI (fast, no backend needed)
 *   Real    → validates BEHAVIOUR: auth, idempotency, DB persistence, pagination edge cases
 *
 * ─── STATUS ──────────────────────────────────────────────────────────────────
 * SCAFFOLD: tests run but skip gracefully until T20-T23 land.
 * Fill-in: after T23 completes, tests should hit the real server via
 * REAL_SERVER_URL injected by realserver-global-setup.ts.
 * ─────────────────────────────────────────────────────────────────────────────
 */
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/contract.tests/**/*.contract.test.ts'],
    exclude: [
      'src/contract.tests/_helpers.ts',
      'src/contract.tests/prism-global-setup.ts',
      'src/contract.tests/realserver-global-setup.ts',
    ],
    // Boot real Hono server once for the entire suite
    globalSetup: './src/contract.tests/realserver-global-setup.ts',
    // Serial: only one server instance; no port conflicts
    forks: { singleFork: true },
    testTimeout: 20_000, // real DB ops + server boot are slower than Prism
    hookTimeout: 20_000,
    reporter: 'verbose',
  },
})
