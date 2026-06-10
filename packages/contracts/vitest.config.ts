import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Contract tests live in src/contract.tests/ and require a live Prism server.
    // They are run separately via vitest.contract.config.ts.
    exclude: ['src/contract.tests/**'],
    coverage: {
      reporter: ['text', 'json-summary'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts'],
    },
  },
})
