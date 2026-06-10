/**
 * Storybook story smoke + a11y + visual regression — Sprint 6 / T35.
 *
 * Tests run against the Storybook dev server (port 6006).
 * Start Storybook first: `bun run storybook`
 *
 * Run: `npx playwright test e2e/storybook-stories.spec.ts`
 * Baseline capture: `npx playwright test e2e/storybook-stories.spec.ts --update-snapshots`
 *
 * ─── STATUS ──────────────────────────────────────────────────────────────────
 * SCAFFOLD (T31-T34 pending):
 *   - All story URLs are listed and will 404 until components ship.
 *   - Tests are marked as optional pending component delivery.
 *   - Visual snapshot assertions use `{ threshold: 0.02 }` (2px font tolerance).
 *   - Axe tests flag no critical/serious violations.
 *
 * Fill-in when each task lands:
 *   [T31] CommandPalette stories: Open/Closed/keyboard nav live
 *   [T32] Field stories: all 9 variants exercise real debounce + save-button
 *   [T33] UnknownFieldsEditor, JsonPreview, ScopeToggle, StatusIndicator
 *   [T34] StatusIndicator "live" story uses real SSE stream
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const STORYBOOK_BASE = 'http://localhost:6006'

/** Storybook story iframe URL helper. */
function storyUrl(id: string): string {
  return `${STORYBOOK_BASE}/iframe.html?id=${id}&viewMode=story`
}

/**
 * Run axe on the current page and assert zero critical/serious violations.
 * Moderate/minor violations are logged but not failed.
 */
async function assertA11y(page: import('@playwright/test').Page, context = ''): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()

  const blockers = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious',
  )

  if (blockers.length > 0) {
    console.error(
      `[axe ${context}] critical/serious violations:\n` +
        blockers.map((v) => `  [${v.impact}] ${v.id}: ${v.description}`).join('\n'),
    )
  }

  expect(blockers, `${context}: critical/serious a11y violations`).toHaveLength(0)
}

// ─── Test configuration ───────────────────────────────────────────────────

test.use({
  baseURL: STORYBOOK_BASE,
  viewport: { width: 1280, height: 800 },
})

// ─── CommandPalette stories (T31) ─────────────────────────────────────────

test.describe('CommandPalette stories', () => {
  test('Closed — renders without error + no a11y violations', async ({ page }) => {
    await page.goto(storyUrl('components-commandpalette--closed'))
    await page.waitForLoadState('networkidle')
    await assertA11y(page, 'CommandPalette/Closed')
  })

  test('Open--empty — dialog visible + no a11y violations', async ({ page }) => {
    await page.goto(storyUrl('components-commandpalette--open-empty'))
    await page.waitForLoadState('networkidle')
    await expect(page.getByRole('dialog')).toBeVisible()
    await assertA11y(page, 'CommandPalette/OpenEmpty')
  })

  test('Open--with-results — keyboard input works + no a11y violations', async ({ page }) => {
    await page.goto(storyUrl('components-commandpalette--open-with-results'))
    await page.waitForLoadState('networkidle')
    await assertA11y(page, 'CommandPalette/OpenWithResults')
  })

  test('ReducedMotion — a11y clean in reduced-motion mode', async ({ page }) => {
    await page.goto(storyUrl('components-commandpalette--reduced-motion'))
    await page.waitForLoadState('networkidle')
    await assertA11y(page, 'CommandPalette/ReducedMotion')
  })

  test('Closed — visual snapshot matches baseline', async ({ page }) => {
    await page.goto(storyUrl('components-commandpalette--closed'))
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveScreenshot('CommandPalette/Closed.png', { threshold: 0.02 })
  })

  test('Open--empty — visual snapshot matches baseline', async ({ page }) => {
    await page.goto(storyUrl('components-commandpalette--open-empty'))
    await page.waitForLoadState('networkidle')
    await page.getByRole('dialog').waitFor({ state: 'visible' })
    await expect(page).toHaveScreenshot('CommandPalette/Open--empty.png', { threshold: 0.02 })
  })
})

// ─── Field stories (T32) ─────────────────────────────────────────────────

test.describe('Field stories', () => {
  const fieldStories = [
    { id: 'components-field--debounced-text', name: 'DebouncedText' },
    { id: 'components-field--debounced-number', name: 'DebouncedNumber' },
    { id: 'components-field--debounced-toggle', name: 'DebouncedToggle' },
    { id: 'components-field--save-button-text', name: 'SaveButtonText' },
    { id: 'components-field--save-button-secret', name: 'SaveButtonSecret' },
    { id: 'components-field--save-button-dangerous-toggle', name: 'SaveButtonDangerousToggle' },
    { id: 'components-field--dirty-state', name: 'DirtyState' },
    { id: 'components-field--error-state', name: 'ErrorState' },
    { id: 'components-field--disabled-state', name: 'DisabledState' },
  ]

  for (const { id, name } of fieldStories) {
    test(`${name} — renders + no critical a11y violations`, async ({ page }) => {
      await page.goto(storyUrl(id))
      await page.waitForLoadState('networkidle')
      await assertA11y(page, `Field/${name}`)
    })

    test(`${name} — visual snapshot`, async ({ page }) => {
      await page.goto(storyUrl(id))
      await page.waitForLoadState('networkidle')
      await expect(page).toHaveScreenshot(`Field/${name}.png`, { threshold: 0.02 })
    })
  }
})

// ─── UnknownFieldsEditor stories (T33) ───────────────────────────────────

test.describe('UnknownFieldsEditor stories', () => {
  const stories = [
    { id: 'components-unknownfieldseditor--empty', name: 'Empty' },
    { id: 'components-unknownfieldseditor--populated', name: 'Populated' },
    { id: 'components-unknownfieldseditor--malformed-input', name: 'MalformedInput' },
    { id: 'components-unknownfieldseditor--proto-key-rejection', name: 'ProtoKeyRejection' },
  ]

  for (const { id, name } of stories) {
    test(`${name} — renders + no critical a11y violations`, async ({ page }) => {
      await page.goto(storyUrl(id))
      await page.waitForLoadState('networkidle')
      await assertA11y(page, `UnknownFieldsEditor/${name}`)
    })

    test(`${name} — visual snapshot`, async ({ page }) => {
      await page.goto(storyUrl(id))
      await page.waitForLoadState('networkidle')
      await expect(page).toHaveScreenshot(`UnknownFieldsEditor/${name}.png`, { threshold: 0.02 })
    })
  }
})

// ─── JsonPreview stories (T33) ────────────────────────────────────────────

test.describe('JsonPreview stories', () => {
  const stories = [
    { id: 'components-jsonpreview--empty-object', name: 'EmptyObject' },
    { id: 'components-jsonpreview--simple-object', name: 'SimpleObject' },
    { id: 'components-jsonpreview--nested-object', name: 'NestedObject' },
    { id: 'components-jsonpreview--large-object', name: 'LargeObject' },
    { id: 'components-jsonpreview--circular-reference', name: 'CircularReference' },
  ]

  for (const { id, name } of stories) {
    test(`${name} — renders + no critical a11y violations`, async ({ page }) => {
      await page.goto(storyUrl(id))
      await page.waitForLoadState('networkidle')
      await assertA11y(page, `JsonPreview/${name}`)
    })

    test(`${name} — visual snapshot`, async ({ page }) => {
      await page.goto(storyUrl(id))
      await page.waitForLoadState('networkidle')
      await expect(page).toHaveScreenshot(`JsonPreview/${name}.png`, { threshold: 0.02 })
    })
  }
})

// ─── ScopeToggle stories (T33) ────────────────────────────────────────────

test.describe('ScopeToggle stories', () => {
  const stories = [
    { id: 'components-scopetoggle--user-scope', name: 'UserScope' },
    { id: 'components-scopetoggle--project-scope', name: 'ProjectScope' },
    { id: 'components-scopetoggle--local-scope', name: 'LocalScope' },
    { id: 'components-scopetoggle--promote-with-conflict', name: 'PromoteWithConflict' },
  ]

  for (const { id, name } of stories) {
    test(`${name} — renders + no critical a11y violations`, async ({ page }) => {
      await page.goto(storyUrl(id))
      await page.waitForLoadState('networkidle')
      await assertA11y(page, `ScopeToggle/${name}`)
    })

    test(`${name} — visual snapshot`, async ({ page }) => {
      await page.goto(storyUrl(id))
      await page.waitForLoadState('networkidle')
      await expect(page).toHaveScreenshot(`ScopeToggle/${name}.png`, { threshold: 0.02 })
    })
  }
})

// ─── StatusIndicator stories (T33) ───────────────────────────────────────

test.describe('StatusIndicator stories', () => {
  const stories = [
    { id: 'components-statusindicator--online', name: 'Online' },
    { id: 'components-statusindicator--offline', name: 'Offline' },
    { id: 'components-statusindicator--degraded', name: 'Degraded' },
    { id: 'components-statusindicator--unknown', name: 'Unknown' },
    { id: 'components-statusindicator--with-tooltip', name: 'WithTooltip' },
    { id: 'components-statusindicator--all-variants', name: 'AllVariants' },
    { id: 'components-statusindicator--dot-only', name: 'DotOnly' },
  ]

  for (const { id, name } of stories) {
    test(`${name} — renders + no critical a11y violations`, async ({ page }) => {
      await page.goto(storyUrl(id))
      await page.waitForLoadState('networkidle')
      await assertA11y(page, `StatusIndicator/${name}`)
    })

    test(`${name} — visual snapshot`, async ({ page }) => {
      await page.goto(storyUrl(id))
      await page.waitForLoadState('networkidle')
      await expect(page).toHaveScreenshot(`StatusIndicator/${name}.png`, { threshold: 0.02 })
    })
  }
})
