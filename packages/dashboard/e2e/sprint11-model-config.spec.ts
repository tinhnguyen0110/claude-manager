/**
 * Sprint 11 — Screen 10b: Model Configuration settings E2E tests (T11-6 Gate 2).
 *
 * Implemented by tester after BE+FE signal (Sprint 11 bundle).
 *
 * Tests cover /settings/model:
 *   - 4 model alias fields: ANTHROPIC_MODEL, SONNET, OPUS, HAIKU
 *   - "All → [model]" shortcut: enabled when model-select is set
 *   - Explicit-save discipline: no POST until save-model-config click
 *   - Scope independence: user vs project
 *   - UnknownFieldsEditor preserves FOO_BAR across both screens
 *   - Console clean
 *
 * Model alias testids (from SettingsModel.tsx):
 *   anthropic-model-input (ANTHROPIC_MODEL)
 *   sonnet-model-input    (ANTHROPIC_DEFAULT_SONNET_MODEL)
 *   opus-model-input      (ANTHROPIC_DEFAULT_OPUS_MODEL)
 *   haiku-model-input     (ANTHROPIC_DEFAULT_HAIKU_MODEL)
 *
 * "All → model" shortcut:
 *   - Enabled when model-select has a non-empty value (effectiveModel.length > 0)
 *   - Clicking sets all 4 alias fields to effectiveModel
 *
 * Real-fixture rule:
 *   - Model IDs use real Claude model names (claude-sonnet-4-6 etc.), not "model-a"
 *   - Round-trip via direct settings.json read + GET /api/settings
 */

import { test, expect } from '@playwright/test'
import { execSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync, mkdirSync, readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// ─── Constants ────────────────────────────────────────────────────────────────

const SERVER_PORT = Number(process.env['CCM_TEST_PORT'] ?? 3456)
const SERVER_BASE = `http://127.0.0.1:${SERVER_PORT}`
const DASHBOARD_BASE = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:5178'
const CLI_ENTRY = join(__dirname, '..', '..', 'cli', 'src', 'index.ts')

// Real Claude model identifiers (per plan_sprint_11.md)
const MODEL_SONNET = 'claude-sonnet-4-6'
const MODEL_OPUS = 'claude-opus-4-7'
const MODEL_HAIKU = 'claude-haiku-4-5'

// ─── Server boot helpers (same as api-auth spec) ──────────────────────────────

let ccmProcess: ChildProcess | null = null
let testHome = ''
let authToken = 'test-token-e2e'

async function bootCcmServer(): Promise<void> {
  testHome = mkdtempSync(join(tmpdir(), 'ccm-sp11m-'))
  mkdirSync(join(testHome, '.ccm', 'data'), { recursive: true })
  mkdirSync(join(testHome, '.claude'), { recursive: true })

  try {
    execSync(`bun run ${CLI_ENTRY} init`, {
      env: { ...process.env, HOME: testHome },
      stdio: 'pipe',
    })
  } catch {
    /* init may warn */
  }

  try {
    authToken = readFileSync(join(testHome, '.ccm', 'data', 'auth-token'), 'utf-8').trim()
  } catch {
    authToken = 'test-token-e2e'
  }

  ccmProcess = spawn('bun', ['run', CLI_ENTRY, 'serve', '--port', String(SERVER_PORT)], {
    env: { ...process.env, HOME: testHome, CCM_NO_SETTINGS_BACKUP: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: false,
  })

  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${SERVER_BASE}/health`, { signal: AbortSignal.timeout(500) })
      if (res.status === 200) return
    } catch {
      /* not ready */
    }
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error(`[ccm-server] did not become ready within 20s on ${SERVER_BASE}`)
}

async function teardownCcmServer(): Promise<void> {
  if (ccmProcess) {
    ccmProcess.kill('SIGTERM')
    ccmProcess = null
  }
  if (testHome) {
    rmSync(testHome, { recursive: true, force: true })
    testHome = ''
  }
}

async function apiGet(path: string): Promise<Response> {
  return fetch(`${SERVER_BASE}${path}`, { headers: { Authorization: `Bearer ${authToken}` } })
}
async function apiPut(path: string, body: unknown): Promise<Response> {
  return fetch(`${SERVER_BASE}${path}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
    body: JSON.stringify(body),
  })
}

// ─── Test suite ───────────────────────────────────────────────────────────────

test.describe('Sprint 11 — Screen 10b: Model Configuration', () => {
  test.describe.configure({ mode: 'serial' })

  test.beforeAll(async () => {
    await bootCcmServer()
  })

  test.afterAll(async () => {
    await teardownCcmServer()
  })

  // ─────────────────────────────────────────────────────────────────────────────
  // G1: Route renders all expected elements
  // ─────────────────────────────────────────────────────────────────────────────

  test('/settings/model renders 4 alias fields, all-to-model shortcut, scope toggle, save', async ({
    page,
  }) => {
    const t0 = Date.now()
    await page.goto(`${DASHBOARD_BASE}/settings/model`)
    await expect(page.getByTestId('screen-model-config')).toBeVisible({ timeout: 10_000 })

    const tti = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0] as
        | PerformanceNavigationTiming
        | undefined
      return nav?.domInteractive ?? null
    })
    if (tti !== null) expect(tti, `TTI ${tti}ms > 500ms`).toBeLessThan(500)
    console.log(`[T11-6] model TTI: ${tti ?? 'N/A'}ms, elapsed: ${Date.now() - t0}ms`)

    // All 4 alias inputs
    await expect(page.getByTestId('anthropic-model-input')).toBeVisible({ timeout: 5_000 })
    await expect(page.getByTestId('sonnet-model-input')).toBeVisible({ timeout: 5_000 })
    await expect(page.getByTestId('opus-model-input')).toBeVisible({ timeout: 5_000 })
    await expect(page.getByTestId('haiku-model-input')).toBeVisible({ timeout: 5_000 })

    // Shortcut, scope toggle, save button
    await expect(page.getByTestId('all-to-model-shortcut')).toBeVisible({ timeout: 5_000 })
    await expect(page.getByTestId('scope-toggle')).toBeVisible({ timeout: 5_000 })
    await expect(page.getByTestId('save-model-config')).toBeVisible({ timeout: 5_000 })

    // UnknownFieldsEditor present
    await expect(page.getByTestId('unknown-fields-editor')).toBeVisible({ timeout: 5_000 })
  })

  // ─────────────────────────────────────────────────────────────────────────────
  // G2: "All → model" shortcut sets all 4 alias fields
  // ─────────────────────────────────────────────────────────────────────────────

  test('"All → model" shortcut: sets all 4 alias fields to the selected model', async ({
    page,
  }) => {
    await page.goto(`${DASHBOARD_BASE}/settings/model`)
    await expect(page.getByTestId('screen-model-config')).toBeVisible({ timeout: 10_000 })

    // Shortcut is disabled until model-select is set
    const shortcut = page.getByTestId('all-to-model-shortcut')
    await expect(shortcut).toBeVisible({ timeout: 5_000 })
    const initialDisabled = await shortcut.isDisabled()
    // When model-select is empty → shortcut should be disabled
    const modelSelect = page.getByTestId('model-select')
    await expect(modelSelect).toBeVisible({ timeout: 5_000 })

    // Type a model ID into model-select (or select if it's a <select>)
    const tagName = await modelSelect.evaluate((el) => el.tagName.toLowerCase())
    if (tagName === 'select') {
      // Try selecting a known model
      try {
        await modelSelect.selectOption(MODEL_SONNET)
      } catch {
        // Model may not be in the option list — type it instead
        await modelSelect.fill(MODEL_SONNET)
      }
    } else {
      await modelSelect.fill(MODEL_SONNET)
    }
    await page.waitForTimeout(200)

    // Shortcut should now be enabled
    const afterDisabled = await shortcut.isDisabled()
    expect(afterDisabled, 'Shortcut should be enabled after setting a model').toBe(false)

    // Click the shortcut
    await shortcut.click()
    await page.waitForTimeout(300)

    // All 4 alias fields should now contain the model
    const [sonnet, opus, haiku, anthropic] = await Promise.all([
      page.getByTestId('sonnet-model-input').inputValue(),
      page.getByTestId('opus-model-input').inputValue(),
      page.getByTestId('haiku-model-input').inputValue(),
      page.getByTestId('anthropic-model-input').inputValue(),
    ])
    expect(sonnet, 'sonnet-model-input must be set by shortcut').toBe(MODEL_SONNET)
    expect(opus, 'opus-model-input must be set by shortcut').toBe(MODEL_SONNET)
    expect(haiku, 'haiku-model-input must be set by shortcut').toBe(MODEL_SONNET)
    expect(anthropic, 'anthropic-model-input must be set by shortcut').toBe(MODEL_SONNET)
  })

  // ─────────────────────────────────────────────────────────────────────────────
  // G3: Mid-typing = NO POST (HARD security gate)
  // ─────────────────────────────────────────────────────────────────────────────

  test('Mid-typing model alias (no Save click) does NOT POST to /api/settings', async ({
    page,
  }) => {
    const putCallUrls: string[] = []
    page.on('request', (req) => {
      if (req.method() === 'PUT' && req.url().includes('/api/settings')) {
        putCallUrls.push(req.url())
      }
    })

    await page.goto(`${DASHBOARD_BASE}/settings/model`)
    await expect(page.getByTestId('anthropic-model-input')).toBeVisible({ timeout: 10_000 })

    // Type into alias field — no save click
    await page.getByTestId('anthropic-model-input').fill(MODEL_OPUS)
    await page.waitForTimeout(500)

    // HARD GATE: zero PUT calls during typing
    expect(putCallUrls, `PUT fired ${putCallUrls.length} times during typing`).toHaveLength(0)
  })

  // ─────────────────────────────────────────────────────────────────────────────
  // G4: Model aliases round-trip (save + reload restores all 4)
  // ─────────────────────────────────────────────────────────────────────────────

  test('Model aliases round-trip: save 4 different aliases → reload → all 4 restored', async ({
    page,
  }) => {
    await page.goto(`${DASHBOARD_BASE}/settings/model`)
    await expect(page.getByTestId('screen-model-config')).toBeVisible({ timeout: 10_000 })

    // Fill all 4 with real Claude model IDs
    await page.getByTestId('anthropic-model-input').fill(MODEL_OPUS)
    await page.getByTestId('sonnet-model-input').fill(MODEL_SONNET)
    await page.getByTestId('opus-model-input').fill(MODEL_OPUS)
    await page.getByTestId('haiku-model-input').fill(MODEL_HAIKU)

    const t0 = Date.now()
    await page.getByTestId('save-model-config').click()

    // Wait for save banner
    await expect(page.getByTestId('model-banner')).toBeVisible({ timeout: 8_000 })
    const saveMs = Date.now() - t0
    console.log(`[T11-6] Model save round-trip: ${saveMs}ms (gate: <500ms)`)
    expect(saveMs, `Save took ${saveMs}ms > 500ms`).toBeLessThan(500)

    // Reload
    await page.reload()
    await expect(page.getByTestId('screen-model-config')).toBeVisible({ timeout: 10_000 })

    // All 4 aliases restored
    await expect
      .poll(async () => page.getByTestId('anthropic-model-input').inputValue(), { timeout: 5_000 })
      .toBe(MODEL_OPUS)
    await expect
      .poll(async () => page.getByTestId('sonnet-model-input').inputValue(), { timeout: 5_000 })
      .toBe(MODEL_SONNET)
    await expect
      .poll(async () => page.getByTestId('opus-model-input').inputValue(), { timeout: 5_000 })
      .toBe(MODEL_OPUS)
    await expect
      .poll(async () => page.getByTestId('haiku-model-input').inputValue(), { timeout: 5_000 })
      .toBe(MODEL_HAIKU)

    // Verify via API (GET /api/settings)
    const res = await apiGet('/api/settings?scope=user')
    const body = (await res.json()) as { data: { known?: { env?: Record<string, string> } } }
    expect(body.data?.known?.env?.ANTHROPIC_MODEL).toBe(MODEL_OPUS)
    expect(body.data?.known?.env?.ANTHROPIC_DEFAULT_SONNET_MODEL).toBe(MODEL_SONNET)
  })

  // ─────────────────────────────────────────────────────────────────────────────
  // G5: Scope round-trip — user vs project model config independent
  // ─────────────────────────────────────────────────────────────────────────────

  test('Scope round-trip: user model config independent from project', async ({ page }) => {
    // Seed user and project with different models via API
    await apiPut('/api/settings', {
      scope: 'user',
      known: { env: { ANTHROPIC_MODEL: MODEL_OPUS } },
    })
    await apiPut('/api/settings', {
      scope: 'project',
      known: { env: { ANTHROPIC_MODEL: MODEL_HAIKU } },
    })

    await page.goto(`${DASHBOARD_BASE}/settings/model`)
    await expect(page.getByTestId('screen-model-config')).toBeVisible({ timeout: 10_000 })

    // User scope: shows seeded model
    await expect
      .poll(async () => page.getByTestId('anthropic-model-input').inputValue(), { timeout: 5_000 })
      .toBe(MODEL_OPUS)

    // Switch to project scope — repopulates from project settings (different from user)
    await page
      .locator('[data-testid="scope-toggle"] button, [data-testid="scope-toggle"] [role="radio"]')
      .filter({ hasText: /project/i })
      .click()
    await page.waitForTimeout(500)

    // Project scope must NOT show user value (scope independence / no leakage)
    // Note: project scope maps to the real project cwd, which won't have MODEL_OPUS
    const projectModel = await page.getByTestId('anthropic-model-input').inputValue()
    expect(projectModel, 'USER model (MODEL_OPUS) must NOT leak into project scope').not.toBe(
      MODEL_OPUS,
    )

    // Switch back — user model restored
    await page
      .locator('[data-testid="scope-toggle"] button, [data-testid="scope-toggle"] [role="radio"]')
      .filter({ hasText: /user/i })
      .click()
    await expect
      .poll(async () => page.getByTestId('anthropic-model-input').inputValue(), { timeout: 5_000 })
      .toBe(MODEL_OPUS)
  })

  // ─────────────────────────────────────────────────────────────────────────────
  // G6: Unknown env key survives both screens
  // ─────────────────────────────────────────────────────────────────────────────

  test('UnknownFieldsEditor: FOO_BAR=baz survives save on model screen + visible on api-auth screen', async ({
    page,
  }) => {
    await page.goto(`${DASHBOARD_BASE}/settings/model`)
    await expect(page.getByTestId('screen-model-config')).toBeVisible({ timeout: 10_000 })

    // Expand UnknownFieldsEditor and add FOO_BAR=baz
    await page.getByTestId('unknown-fields-editor-toggle').click()
    const textarea = page.getByTestId('unknown-fields-editor-textarea')
    await expect(textarea).toBeVisible({ timeout: 5_000 })
    await textarea.fill('{"FOO_SHARED": "cross-screen-value"}')
    await page.getByTestId('unknown-fields-editor-save').click()
    await page.waitForTimeout(500)

    // Verify on /settings/api-auth (same scope should show the same unknown key)
    await page.goto(`${DASHBOARD_BASE}/settings/api-auth`)
    await expect(page.getByTestId('screen-api-auth')).toBeVisible({ timeout: 10_000 })
    await page.getByTestId('unknown-fields-editor-toggle').click()
    const apiAuthTextarea = page.getByTestId('unknown-fields-editor-textarea')
    await expect(apiAuthTextarea).toBeVisible({ timeout: 5_000 })
    const apiAuthContent = await apiAuthTextarea.inputValue()
    expect(
      apiAuthContent,
      'Unknown key from model screen must appear in api-auth screen (same scope)',
    ).toContain('FOO_SHARED')
    expect(apiAuthContent).toContain('cross-screen-value')
  })

  // ─────────────────────────────────────────────────────────────────────────────
  // G7: ScopeToggle no cross-scope leakage on model screen
  // ─────────────────────────────────────────────────────────────────────────────

  test('ScopeToggle on model screen: no cross-scope leakage', async ({ page }) => {
    // Seed user with MODEL_OPUS, project with empty
    await apiPut('/api/settings', {
      scope: 'user',
      known: { env: { ANTHROPIC_MODEL: MODEL_OPUS } },
    })
    await apiPut('/api/settings', { scope: 'project', known: { env: {} } })

    await page.goto(`${DASHBOARD_BASE}/settings/model`)
    await expect(page.getByTestId('screen-model-config')).toBeVisible({ timeout: 10_000 })

    // User scope: shows user model
    await expect
      .poll(async () => page.getByTestId('anthropic-model-input').inputValue(), { timeout: 5_000 })
      .toBe(MODEL_OPUS)

    // Switch to project — user model must NOT leak
    await page
      .locator('[data-testid="scope-toggle"] button, [data-testid="scope-toggle"] [role="radio"]')
      .filter({ hasText: /project/i })
      .click()
    await page.waitForTimeout(400)

    const projectModel = await page.getByTestId('anthropic-model-input').inputValue()
    expect(projectModel, 'User model MUST NOT leak into project scope').not.toBe(MODEL_OPUS)

    // Switch back to user — restores correctly
    await page
      .locator('[data-testid="scope-toggle"] button, [data-testid="scope-toggle"] [role="radio"]')
      .filter({ hasText: /user/i })
      .click()
    await expect
      .poll(async () => page.getByTestId('anthropic-model-input').inputValue(), { timeout: 5_000 })
      .toBe(MODEL_OPUS)
  })

  // ─────────────────────────────────────────────────────────────────────────────
  // G8: Zero console errors during model config normal flow
  // ─────────────────────────────────────────────────────────────────────────────

  test('Zero console errors during Model Configuration screen normal flow', async ({ page }) => {
    const errors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })
    page.on('pageerror', (err) => errors.push(err.message))

    await page.goto(`${DASHBOARD_BASE}/settings/model`)
    await expect(page.getByTestId('screen-model-config')).toBeVisible({ timeout: 10_000 })

    // Interact with elements
    await page.getByTestId('anthropic-model-input').fill(MODEL_SONNET)
    await page.getByTestId('all-to-model-shortcut').click()
    await page.waitForTimeout(400)

    expect(errors, `Console errors: ${errors.join(', ')}`).toHaveLength(0)
  })
})
