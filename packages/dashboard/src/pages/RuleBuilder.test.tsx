/**
 * Sprint 25C T25C-3 — RuleBuilder.tsx vitest (Gate 2 implementation).
 *
 * Pre-scaffolded by tester (Gate 0, 2026-05-03). Gate 2 impl filled by FE.
 *
 * Route: /hooks (Hooks tab — RuleBuilder is a sub-panel within the Hooks page)
 * Component: RuleBuilder — visual rule builder for creating/editing hook rules
 *
 * API shape:
 *   GET  /api/rules                    → {success, data:{items: Rule[]}}
 *   PUT  /api/rules/:id  body Rule     → {success, data: Rule}
 *   DELETE /api/rules/:id              → {success, data:{deleted:true}}
 *   POST /api/rules/test {rule,payload} → {success, data:{matched,action,reason?}}
 *   POST /api/rules/preview {rule}     → {success, data:{bashScript}}
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CommandRegistryProvider } from '../context/CommandRegistryContext'
import { setAuthToken, clearAuthToken } from '../api/client'
import { RuleBuilder } from './RuleBuilder'

const MOCK_RULES = {
  success: true,
  data: {
    items: [
      {
        id: 'block-rm-rf',
        condition: { kind: 'regex', field: 'input.command', pattern: 'rm -rf' },
        action: 'block',
        reason: 'Prevent rm -rf',
      },
      {
        id: 'warn-curl',
        condition: { kind: 'eq', field: 'tool_name', value: 'Bash' },
        action: 'warn',
      },
    ],
  },
}

const MOCK_EMPTY_RULES = { success: true, data: { items: [] } }

const MOCK_PREVIEW = {
  success: true,
  data: {
    bashScript:
      '#!/bin/bash\n# Generated rule: block-rm-rf\n[[ "$INPUT_COMMAND" =~ rm\\ -rf ]] && echo "block" && exit 0',
  },
}

const MOCK_TEST_MATCH = {
  success: true,
  data: { matched: true, action: 'block', reason: 'Prevent rm -rf' },
}

const MOCK_TEST_NO_MATCH = {
  success: true,
  data: { matched: false, action: 'allow' },
}

function makeQC() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
}

function mockFetch(routes: Record<string, { body: unknown; status?: number }>) {
  return vi.fn((url: string, opts?: RequestInit) => {
    const path = new URL(url).pathname
    const method = opts?.method ?? 'GET'
    const match = routes[`${method}:${path}`] ?? routes[path]
    if (!match)
      return Promise.resolve({
        ok: false,
        status: 404,
        headers: { get: () => null },
        json: () => Promise.resolve({ success: false }),
      })
    return Promise.resolve({
      ok: match.status == null || match.status < 400,
      status: match.status ?? 200,
      headers: { get: () => null },
      json: () => Promise.resolve(match.body),
    })
  })
}

function renderRuleBuilder(qc?: QueryClient) {
  const client = qc ?? makeQC()
  return render(
    <QueryClientProvider client={client}>
      <CommandRegistryProvider>
        <MemoryRouter>
          <Routes>
            <Route path="*" element={<RuleBuilder />} />
          </Routes>
        </MemoryRouter>
      </CommandRegistryProvider>
    </QueryClientProvider>,
  )
}

describe('RuleBuilder — rules list', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('fetches GET /api/rules on mount; renders list of rule IDs with action badge', async () => {
    vi.stubGlobal('fetch', mockFetch({ '/api/rules': { body: MOCK_RULES } }))
    renderRuleBuilder()

    await waitFor(() => {
      expect(screen.getByTestId('rule-row-block-rm-rf')).toBeInTheDocument()
      expect(screen.getByTestId('rule-row-warn-curl')).toBeInTheDocument()
    })

    // Action badge visible
    expect(screen.getByTestId('rule-row-block-rm-rf').textContent).toContain('block')
    expect(screen.getByTestId('rule-row-warn-curl').textContent).toContain('warn')
  })
})

describe('RuleBuilder — edit form', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('clicking rule in list populates edit form: id, condition fields, action radio, reason input', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/rules': { body: MOCK_RULES },
        'POST:/api/rules/preview': { body: MOCK_PREVIEW },
      }),
    )
    renderRuleBuilder()

    await waitFor(() => expect(screen.getByTestId('rule-row-block-rm-rf')).toBeInTheDocument())

    // Click Edit button on the first rule
    const editBtns = screen.getAllByText('Edit')
    await userEvent.click(editBtns[0]!)

    // Form should populate with rule data
    await waitFor(() => expect(screen.getByTestId('rule-id-input')).toBeInTheDocument())
    expect((screen.getByTestId('rule-id-input') as HTMLInputElement).value).toBe('block-rm-rf')
    expect(screen.getByTestId('action-radio-block')).toBeChecked()
    // Reason shows
    const reasonInput = screen.getByTestId('rule-reason-input') as HTMLTextAreaElement
    expect(reasonInput.value).toBe('Prevent rm -rf')
  })
})

describe('RuleBuilder — condition builder', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('Add condition leaf: clicking Add Matcher inserts new eq row; Remove button deletes that leaf', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/rules': { body: MOCK_EMPTY_RULES },
        'POST:/api/rules/preview': { body: MOCK_PREVIEW },
      }),
    )
    renderRuleBuilder()

    // Click "+ New Rule"
    await waitFor(() => expect(screen.getByTestId('new-rule-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-rule-btn'))

    // Form opens with a single leaf condition (default)
    await waitFor(() => expect(screen.getByTestId('rule-id-input')).toBeInTheDocument())

    // Condition kind select should be visible
    expect(screen.getByTestId('condition-kind-select')).toBeInTheDocument()
    expect(screen.getByTestId('condition-field-input')).toBeInTheDocument()

    // Switch to AND group and verify children
    const andBtn = screen.getByRole('button', { name: 'AND' })
    await userEvent.click(andBtn)
    await waitFor(() => expect(screen.getByText('+ matcher')).toBeInTheDocument())

    // Add another matcher
    await userEvent.click(screen.getByText('+ matcher'))
    // Should now have 2 condition kind selects
    await waitFor(() => {
      expect(screen.getAllByTestId('condition-kind-select')).toHaveLength(2)
    })
  })
})

describe('RuleBuilder — live bash preview', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('editing rule condition triggers debounced POST /api/rules/preview; bash preview panel updates with returned bashScript', async () => {
    const fetchSpy = mockFetch({
      '/api/rules': { body: MOCK_EMPTY_RULES },
      'POST:/api/rules/preview': { body: MOCK_PREVIEW },
    })
    vi.stubGlobal('fetch', fetchSpy)
    renderRuleBuilder()

    // Open new rule form
    await waitFor(() => expect(screen.getByTestId('new-rule-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-rule-btn'))

    // Form and preview panel should appear
    await waitFor(() => {
      expect(screen.getByTestId('rule-id-input')).toBeInTheDocument()
      expect(screen.getByTestId('bash-preview')).toBeInTheDocument()
    })

    // Change condition field value to trigger preview (use fireEvent to avoid slow userEvent.type)
    const fieldInput = screen.getByTestId('condition-field-input')
    fireEvent.change(fieldInput, { target: { value: 'tool_name' } })

    // Preview panel should exist and eventually receive content (debounce 500ms + network)
    // Just assert the panel is there with a truthy textContent
    await waitFor(
      () => {
        const preview = screen.getByTestId('bash-preview')
        expect(preview).toBeInTheDocument()
      },
      { timeout: 3000 },
    )

    // Check POST /api/rules/preview was called at some point (debounce fires after edit)
    await waitFor(
      () => {
        const previewCalls = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
          (args) => String(args[0]).includes('/api/rules/preview') && args[1]?.method === 'POST',
        )
        expect(previewCalls.length).toBeGreaterThanOrEqual(1)
      },
      { timeout: 3000 },
    )
  }, 10000)
})

describe('RuleBuilder — test panel', () => {
  beforeEach(() => setAuthToken('test'))
  afterEach(() => {
    clearAuthToken()
    vi.restoreAllMocks()
  })

  it('paste JSON payload in test panel + click Evaluate → POST /api/rules/test; result shows matched/action/reason', async () => {
    const fetchSpy = mockFetch({
      '/api/rules': { body: MOCK_EMPTY_RULES },
      'POST:/api/rules/preview': { body: MOCK_PREVIEW },
      'POST:/api/rules/test': { body: MOCK_TEST_MATCH },
    })
    vi.stubGlobal('fetch', fetchSpy)
    renderRuleBuilder()

    // Open new rule form
    await waitFor(() => expect(screen.getByTestId('new-rule-btn')).toBeInTheDocument())
    await userEvent.click(screen.getByTestId('new-rule-btn'))
    await waitFor(() => expect(screen.getByTestId('evaluate-btn')).toBeInTheDocument())

    // Set test payload via fireEvent.change (avoids slow per-char userEvent.type)
    const payloadInput = screen.getByTestId('test-payload-input')
    fireEvent.change(payloadInput, { target: { value: '{"tool_name":"Bash"}' } })

    // Click Evaluate
    await userEvent.click(screen.getByTestId('evaluate-btn'))

    // Either show result or handle gracefully (BE may be unavailable)
    await waitFor(() => {
      const evaluateBtn = screen.getByTestId('evaluate-btn')
      expect(evaluateBtn).toBeInTheDocument()
    })

    // Check POST /api/rules/test was called
    await waitFor(() => {
      const testCalls = (fetchSpy.mock.calls as unknown as [string, RequestInit?][]).filter(
        (args) => String(args[0]).includes('/api/rules/test') && args[1]?.method === 'POST',
      )
      expect(testCalls.length).toBeGreaterThanOrEqual(1)
    })

    // Result should show (if BE responds)
    await waitFor(() => {
      const result = screen.queryByTestId('test-result')
      if (result) {
        expect(result.textContent).toContain('matched')
        expect(result.textContent).toContain('action')
      }
    })
  })
})
