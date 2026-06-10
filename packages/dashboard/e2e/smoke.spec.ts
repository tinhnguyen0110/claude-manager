// E2E smoke test — Sprint 1.
// Verifies the dashboard boots, the app-shell is visible, and there are no critical a11y violations.
// Real user-journey tests (login, session management, etc.) land in Sprint 6+.

import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test.describe('Dashboard smoke', () => {
  test('app-shell is visible on load', async ({ page }) => {
    await page.goto('/')
    const shell = page.getByTestId('app-shell')
    await expect(shell).toBeVisible()
  })

  test('status bar renders', async ({ page }) => {
    await page.goto('/')
    const statusbar = page.getByTestId('statusbar')
    await expect(statusbar).toBeVisible()
  })

  test('no critical a11y violations on home page', async ({ page }) => {
    await page.goto('/')
    // Wait for the shell to be fully rendered before auditing
    await page.getByTestId('app-shell').waitFor({ state: 'visible' })

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()

    const criticalViolations = results.violations.filter((v) => v.impact === 'critical')

    // Report violations to aid debugging before asserting
    if (criticalViolations.length > 0) {
      console.error('Critical a11y violations:', JSON.stringify(criticalViolations, null, 2))
    }

    expect(criticalViolations).toHaveLength(0)
  })
})
