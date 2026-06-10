import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    // `*.bun.test.ts` runs under Bun's native test runner because it loads
    // `bun:sqlite` (transitively via @ccm/server). Same convention as the
    // server package — see vitest.config.ts there.
    exclude: ['**/*.bun.test.ts'],
    coverage: {
      reporter: ['text', 'json-summary'],
      include: ['src/**/*.ts'],
    },
  },
})
