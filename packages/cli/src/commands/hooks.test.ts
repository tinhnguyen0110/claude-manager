/**
 * Tests for ccm hooks subcommands (Sprint 9 T9-5).
 *
 * Uses vitest module mocking to avoid network calls.
 * Sprint 9 fix: delete_ helper now mocked + verified (catches raw-fetch auth bug).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../lib/server-client.js', () => ({
  get: vi.fn(),
  post: vi.fn(),
  delete_: vi.fn(),
  getUnauthenticated: vi.fn(),
}))

import * as serverClient from '../lib/server-client.js'
import { runHooksList, runHooksSync, runHooksRemove } from './hooks.js'

const ORIGIN = 'http://127.0.0.1:3456'
const mockGet = serverClient.get as ReturnType<typeof vi.fn>
const mockPost = serverClient.post as ReturnType<typeof vi.fn>
const mockDelete = serverClient.delete_ as ReturnType<typeof vi.fn>

beforeEach(() => {
  mockGet.mockReset()
  mockPost.mockReset()
  mockDelete.mockReset()
})

describe('runHooksList', () => {
  it('calls GET /api/hooks?scope=global', async () => {
    mockGet.mockResolvedValueOnce({
      kind: 'ok',
      status: 200,
      body: { data: { definitions: [], instances: [] } },
    })
    const writeStub = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)

    await runHooksList({ scope: 'global', origin: ORIGIN })

    expect(mockGet).toHaveBeenCalledWith(
      '/api/hooks?scope=global',
      expect.objectContaining({ origin: ORIGIN }),
    )
    writeStub.mockRestore()
  })

  it('prints "ccm init" message when unauthenticated', async () => {
    mockGet.mockResolvedValueOnce({ kind: 'unauthenticated' })
    const stderrStub = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const exitStub = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('exit')
    }) as () => never)

    await expect(runHooksList({ scope: 'global', origin: ORIGIN })).rejects.toThrow('exit')
    expect(stderrStub).toHaveBeenCalledWith(expect.stringContaining('ccm init'))

    stderrStub.mockRestore()
    exitStub.mockRestore()
  })
})

describe('runHooksRemove', () => {
  it('uses delete_ helper (not raw fetch) — catches auth bug', async () => {
    // First call: GET list to find instance
    mockGet.mockResolvedValueOnce({
      kind: 'ok',
      status: 200,
      body: {
        data: {
          definitions: [{ id: 'hd_sess', name: 'SessionStart handler' }],
          instances: [{ id: 'hi_123', definitionId: 'hd_sess', enabled: true, scope: 'global' }],
        },
      },
    })
    // Second call: DELETE
    mockDelete.mockResolvedValueOnce({ kind: 'ok', status: 204, body: null })
    const writeStub = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const stdinStub = vi.spyOn(process.stdin, 'once').mockImplementation(((
      _ev: string,
      cb: (d: Buffer) => void,
    ) => {
      cb(Buffer.from('y\n'))
      return process.stdin
    }) as typeof process.stdin.once)

    await runHooksRemove('hi_123', { yes: true, origin: ORIGIN })

    // Must call delete_ helper, NOT raw fetch
    expect(mockDelete).toHaveBeenCalledWith(
      '/api/hooks/hi_123?kind=instance',
      expect.objectContaining({ origin: ORIGIN }),
    )
    writeStub.mockRestore()
    stdinStub.mockRestore()
  })
})

describe('runHooksSync', () => {
  it('calls POST /api/hooks/sync with correct body', async () => {
    mockPost.mockResolvedValueOnce({
      kind: 'ok',
      status: 200,
      body: {
        data: {
          direction: 'db-to-file',
          scope: 'global',
          updated: 1,
          deleted: 0,
          settingsJsonPath: '/tmp/settings.json',
        },
      },
    })
    const writeStub = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)

    await runHooksSync({ direction: 'db-to-file', scope: 'global', origin: ORIGIN })

    expect(mockPost).toHaveBeenCalledWith(
      '/api/hooks/sync',
      { direction: 'db-to-file', scope: 'global' },
      expect.objectContaining({ origin: ORIGIN }),
    )
    writeStub.mockRestore()
  })

  it('prints "ccm init" message when unauthenticated', async () => {
    mockPost.mockResolvedValueOnce({ kind: 'unauthenticated' })
    const stderrStub = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const exitStub = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('exit')
    }) as () => never)

    await expect(
      runHooksSync({ direction: 'db-to-file', scope: 'global', origin: ORIGIN }),
    ).rejects.toThrow('exit')
    expect(stderrStub).toHaveBeenCalledWith(expect.stringContaining('ccm init'))

    stderrStub.mockRestore()
    exitStub.mockRestore()
  })
})
