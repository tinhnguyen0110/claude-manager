/**
 * Vitest config for contract tests.
 *
 * Runs *.contract.test.ts files against a live Prism mock server.
 * Prism is booted once via globalSetup and killed after all tests complete.
 *
 * Separate from vitest.config.ts (unit tests) so that:
 *   bun run test:unit  → unit tests only (fast, no network)
 *   bun run test:contract → contract tests against Prism (requires network)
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
    // Boot Prism once for the entire suite
    globalSetup: './src/contract.tests/prism-global-setup.ts',
    // Contract tests run in a single fork to avoid Prism port conflicts
    forks: { singleFork: true },
    testTimeout: 15_000,
    hookTimeout: 15_000,
    // Reporter: show todo count so we can track coverage progress
    reporter: 'verbose',
  },
})
