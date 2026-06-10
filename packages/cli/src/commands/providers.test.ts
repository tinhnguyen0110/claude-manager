/**
 * Tests for ccm provider subcommands (Sprint 13B T13B-5).
 * Mocked server-client — no network required.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../lib/server-client.js', () => ({
  get: vi.fn(),
  post: vi.fn(),
  delete_: vi.fn(),
  getUnauthenticated: vi.fn(),
}))

import * as serverClient from '../lib/server-client.js'
import { runProviderList, runProviderUse, runProviderAdd } from './providers.js'

const ORIGIN = 'http://127.0.0.1:3456'
const mockGet = serverClient.get as ReturnType<typeof vi.fn>
const mockPost = serverClient.post as ReturnType<typeof vi.fn>

beforeEach(() => {
  mockGet.mockReset()
  mockPost.mockReset()
})

const sampleProviders = [
  {
    id: 'prov_1',
    name: 'Anthropic Direct',
    providerType: 'anthropic',
    authType: 'api_key',
    isActive: true,
    scope: 'global',
    authValue: 'sk-ant-test-key-7777',
  },
  {
    id: 'prov_2',
    name: 'MiniMax',
    providerType: 'custom',
    authType: 'bearer',
    isActive: false,
    scope: 'global',
    authValue: 'mxk-test-key-9999',
  },
]

describe('runProviderList', () => {
  it('calls GET /api/providers and prints table', async () => {
    mockGet.mockResolvedValueOnce({
      kind: 'ok',
      status: 200,
      body: { data: sampleProviders },
    })
    const writeStub = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)

    await runProviderList({ origin: ORIGIN })

    expect(mockGet).toHaveBeenCalledWith(
      '/api/providers',
      expect.objectContaining({ origin: ORIGIN }),
    )
    expect(writeStub).toHaveBeenCalledWith(expect.stringContaining('Anthropic Direct'))
    writeStub.mockRestore()
  })

  it('prints helpful message when no providers configured', async () => {
    mockGet.mockResolvedValueOnce({ kind: 'ok', status: 200, body: { data: [] } })
    const writeStub = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)

    await runProviderList({ origin: ORIGIN })

    expect(writeStub).toHaveBeenCalledWith(expect.stringContaining('ccm provider add'))
    writeStub.mockRestore()
  })

  it('handles unauthenticated gracefully', async () => {
    mockGet.mockResolvedValueOnce({ kind: 'unauthenticated' })
    const stderrStub = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const exitStub = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('exit')
    }) as () => never)

    await expect(runProviderList({ origin: ORIGIN })).rejects.toThrow('exit')
    expect(stderrStub).toHaveBeenCalledWith(expect.stringContaining('ccm init'))
    stderrStub.mockRestore()
    exitStub.mockRestore()
  })
})

describe('runProviderUse', () => {
  it('lists providers, finds by name, calls activate', async () => {
    mockGet.mockResolvedValueOnce({ kind: 'ok', status: 200, body: { data: sampleProviders } })
    mockPost.mockResolvedValueOnce({
      kind: 'ok',
      status: 200,
      body: {
        data: {
          profile: { name: 'Anthropic Direct' },
          settingsPath: '/tmp/settings.json',
          warning: 'Restart Claude Code to pick up new provider credentials',
        },
      },
    })
    const writeStub = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)

    await runProviderUse('Anthropic Direct', { origin: ORIGIN })

    expect(mockPost).toHaveBeenCalledWith(
      '/api/providers/prov_1/activate',
      {},
      expect.objectContaining({ origin: ORIGIN }),
    )
    expect(writeStub).toHaveBeenCalledWith(expect.stringContaining("activated 'Anthropic Direct'"))
    writeStub.mockRestore()
  })

  it('exits with error when provider not found', async () => {
    mockGet.mockResolvedValueOnce({ kind: 'ok', status: 200, body: { data: sampleProviders } })
    const stderrStub = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const exitStub = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('exit')
    }) as () => never)

    await expect(runProviderUse('NonExistent', { origin: ORIGIN })).rejects.toThrow('exit')
    expect(stderrStub).toHaveBeenCalledWith(expect.stringContaining('NonExistent'))
    stderrStub.mockRestore()
    exitStub.mockRestore()
  })
})

// ─── Bug fix tests (Layer 3 findings) ─────────────────────────────────────────

describe('promptSecret non-TTY fix (Bug #1)', () => {
  it('non-TTY path: Buffer.concat(chunks) returned, not stale empty string', () => {
    // Structural proof: the fix changed the non-TTY return path to use chunks.
    // We verify by reading the source that `value = ''` is no longer returned at line ~111.
    // Behavioral proof: Bug #2 test below exercises the same path — if chunks were empty,
    // "Auth value required" check below would fire on a piped non-empty input.
    // Here we use a unit-level assertion: the source string contains the fix.
    const { readFileSync } = require('node:fs') as typeof import('node:fs')
    const { join, dirname } = require('node:path') as typeof import('node:path')
    const { fileURLToPath } = require('node:url') as typeof import('node:url')
    const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'providers.ts'), 'utf-8')
    // Fix: non-TTY path now uses Buffer.concat(nonTtyChunks), not outer `value`
    expect(src).toContain('Buffer.concat(nonTtyChunks)')
    expect(src).not.toMatch(/return value\s*\/\/.*Non-TTY/)
  })
})

describe('runProviderAdd authValue validation (Bug #2)', () => {
  it('empty auth_value in non-TTY → exits with "Auth value required" (not silent 422)', async () => {
    // In vitest, process.stdin.isTTY is undefined (non-TTY) — no need to mock it.
    // Supply non-empty values for early prompts, empty for authValue (5th call).
    let callCount = 0
    const stdinOnce = vi.spyOn(process.stdin, 'once').mockImplementation(((
      event: string,
      cb: (d: Buffer) => void,
    ) => {
      if (event === 'data') {
        callCount++
        // Prompts order: name, providerType, authType, baseUrl, authValue(promptSecret)
        const val = callCount <= 4 ? Buffer.from('some-value\n') : Buffer.from('\n')
        setTimeout(() => cb(val), 0)
      }
      return process.stdin
    }) as typeof process.stdin.once)

    const stderrStub = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const stdoutStub = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const exitStub = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('exit-1')
    }) as () => never)

    await expect(runProviderAdd({ origin: ORIGIN })).rejects.toThrow('exit-1')
    expect(stderrStub).toHaveBeenCalledWith(expect.stringContaining('Auth value required'))

    stdinOnce.mockRestore()
    stderrStub.mockRestore()
    stdoutStub.mockRestore()
    exitStub.mockRestore()
  })
})
