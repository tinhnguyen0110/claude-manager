import { defineConfig } from 'vitest/config'

// Integration tests: run real Hono app against :memory: SQLite.
// No mocking allowed — per CLAUDE.md feedback rule.
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/integration/**/*.test.ts'],
    coverage: {
      reporter: ['text', 'json-summary'],
      include: ['src/**/*.ts'],
    },
  },
})
