/**
 * Sprint 15A T15A-4 — E2E coverage gap fill.
 *
 * Adds 1 happy-path test per v1 screen that had no dedicated E2E test.
 *
 * Coverage matrix before this file:
 *   /                        smoke.spec.ts ✅ (app-shell, a11y)
 *   /sessions                sprint8E-cutover.spec.ts ✅
 *   /sessions/:id            sprint8E-cutover.spec.ts + sprint7 ✅
 *   /timeline/:id            sprint8E-cutover.spec.ts ✅
 *   /hooks                   sprint9-hook-manager.spec.ts ✅
 *   /hooks/builder           sprint10-hook-builder.spec.ts ✅
 *   /settings/api-auth       sprint11-api-auth.spec.ts ✅
 *   /settings/model          sprint11-model-config.spec.ts ✅
 *   /settings/feature-flags  sprint12-feature-flags.spec.ts ✅
 *   /settings/providers      sprint13b-providers.spec.ts ✅
 *   /ccm-config              ← GAP (real Settings screen, no E2E)
 *   Placeholder routes       ← GAP (10 routes — /tasks /plans /agents /skills /mcp
 *                               /cc-settings /analytics /plugins /status-line /providers)
 *
 * This file:
 *   G1 /ccm-config: Settings screen renders (version, uptime OR offline state)
 *   G2 Placeholder routes: all 10 render without crash or console errors
 *   G3 Navigation: Shell nav links all target valid routes (no 404s)
 *
 * Design: compatible with default playwright.config.ts (no separate server boot).
 * Tests work in offline state (server not running) — verify UI render, not data.
 */

import { test, expect } from '@playwright/test'

// ─── Placeholder routes ───────────────────────────────────────────────────────

// All Placeholder routes and their screenIds (from App.tsx)
const PLACEHOLDER_ROUTES = [
  { path: '/tasks', screenId: 'S04', title: 'Task Board' },
  { path: '/plans', screenId: 'S05', title: 'Plans' },
  { path: '/agents', screenId: 'S07', title: 'Agents' },
  { path: '/skills', screenId: 'S08', title: 'Skills' },
  { path: '/mcp', screenId: 'S09', title: 'MCP Servers' },
  { path: '/cc-settings', screenId: 'S10', title: 'Claude Settings' },
  { path: '/analytics', screenId: 'S11', title: 'Analytics' },
  { path: '/plugins', screenId: 'S17', title: 'Plugins' },
  { path: '/status-line', screenId: 'S18', title: 'Status Line' },
  { path: '/providers', screenId: 'S19', title: 'Providers' },
] as const

// ─── Test suite ───────────────────────────────────────────────────────────────

test.describe('Sprint 15A — E2E coverage gaps', () => {
  // ─── G1: /ccm-config (Settings screen — real implementation) ───────────────

  test('G1 /ccm-config: Settings screen renders (version/uptime or offline indicator)', async ({
    page,
  }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })

    await page.goto('/ccm-config')

    // App shell must render (not a blank page crash)
    await expect(page.getByTestId('app-shell')).toBeVisible({ timeout: 10_000 })

    // screen-settings renders in one of 3 states: loading / offline / content
    await expect(page.getByTestId('screen-settings')).toBeVisible({ timeout: 8_000 })

    // Page renders something meaningful (not empty)
    const content = await page.getByTestId('screen-settings').textContent()
    expect(content?.length).toBeGreaterThan(0)

    // Zero crashes
    expect(
      errors.filter((e) => !e.includes('fetch')),
      `Console errors: ${errors.join(', ')}`,
    ).toHaveLength(0)
  })

  // ─── G2: Placeholder routes ────────────────────────────────────────────────

  test('G2 All Placeholder routes render without crash or console errors', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })

    for (const route of PLACEHOLDER_ROUTES) {
      await page.goto(route.path)

      // App shell visible
      await expect(page.getByTestId('app-shell')).toBeVisible({ timeout: 10_000 })

      // Placeholder renders with its screenId
      await expect(page.getByTestId(`screen-${route.screenId}`)).toBeVisible({ timeout: 5_000 })

      // Title visible as a heading (avoid strict-mode violation from nav label)
      await expect(page.getByRole('heading', { name: route.title })).toBeVisible({ timeout: 3_000 })
    }

    // Zero JS errors across all placeholder routes
    expect(errors, `JS errors navigating placeholders: ${errors.join(', ')}`).toHaveLength(0)
  })

  // ─── G3: Shell navigation — all links navigate without hard 404 ────────────

  test('G3 Shell navigation links load without blank page or hard crash', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('app-shell')).toBeVisible({ timeout: 10_000 })

    // Key nav destinations that real users click
    const navRoutes = [
      '/',
      '/sessions',
      '/hooks',
      '/settings/api-auth',
      '/settings/providers',
      '/ccm-config',
    ]

    for (const route of navRoutes) {
      await page.goto(route)
      await page.waitForLoadState('domcontentloaded')

      // App shell must still be present (SPA router didn't crash)
      await expect(page.getByTestId('app-shell')).toBeVisible({ timeout: 5_000 })

      // No full-page "not found" (404 route shows Placeholder with screenId "404")
      const is404 = await page.getByTestId('screen-404').isVisible()
      expect(is404, `${route} shows 404 screen`).toBe(false)
    }
  })
})
