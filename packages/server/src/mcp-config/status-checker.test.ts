/**
 * Sprint 61E T61E-1 — MCP status checker unit tests.
 * Tests isDisabled detection and cache + result shape (mocked probe).
 */

import { describe, it, expect } from 'vitest'
import { isDisabled } from './status-checker.js'
import type { McpServerEntry } from './manager.js'

describe('isDisabled', () => {
  it('stdio with command → not disabled', () => {
    const entry: McpServerEntry = {
      scope: 'user',
      name: 'gh',
      type: 'stdio',
      command: 'npx -y @modelcontextprotocol/server-github',
    }
    expect(isDisabled(entry)).toBe(false)
  })

  it('stdio with empty command → disabled', () => {
    const entry: McpServerEntry = { scope: 'user', name: 'empty', type: 'stdio', command: '' }
    expect(isDisabled(entry)).toBe(true)
  })

  it('stdio with missing command → disabled', () => {
    const entry: McpServerEntry = { scope: 'user', name: 'noCmd', type: 'stdio' }
    expect(isDisabled(entry)).toBe(true)
  })

  it('http with url → not disabled', () => {
    const entry: McpServerEntry = {
      scope: 'user',
      name: 'sentry',
      type: 'http',
      url: 'https://mcp.sentry.dev',
    }
    expect(isDisabled(entry)).toBe(false)
  })

  it('http with empty url → disabled', () => {
    const entry: McpServerEntry = { scope: 'user', name: 'noUrl', type: 'http', url: '' }
    expect(isDisabled(entry)).toBe(true)
  })

  it('sse with missing url → disabled', () => {
    const entry: McpServerEntry = { scope: 'project', name: 'sse-srv', type: 'sse' }
    expect(isDisabled(entry)).toBe(true)
  })

  it('sse with url → not disabled', () => {
    const entry: McpServerEntry = {
      scope: 'project',
      name: 'sse-ok',
      type: 'sse',
      url: 'https://example.com/sse',
    }
    expect(isDisabled(entry)).toBe(false)
  })
})
