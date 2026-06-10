// Watcher unit tests — Sprint 4 / T23.
//
// We use real fs.watch against a temp directory so the debouncing + rename
// handling actually runs through Node's native watcher. Each test cleans up
// its temp dir + stops the watcher.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Broadcaster, type BroadcastEvent } from './broadcaster.js'
import { SettingsWatcher } from './watcher.js'

let tmp: string
let broadcaster: Broadcaster
let received: BroadcastEvent[]
let watcher: SettingsWatcher | undefined

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'ccm-watcher-'))
  broadcaster = new Broadcaster()
  received = []
})

afterEach(() => {
  watcher?.stop()
  watcher = undefined
  broadcaster.closeAll()
  rmSync(tmp, { recursive: true, force: true })
})

function startWatchingProjectOnly(opts: { debounceMs?: number } = {}) {
  // Hook into a subscriber so we can synchronously inspect what was published.
  const sub = broadcaster.subscribe()
  ;(async () => {
    for await (const e of sub.events) received.push(e)
  })().catch(() => undefined)

  const projectDir = join(tmp, '.claude')
  mkdirSync(projectDir, { recursive: true })
  const projectPath = join(projectDir, 'settings.json')
  writeFileSync(projectPath, '{}', 'utf-8')

  watcher = new SettingsWatcher(broadcaster, {
    globalPath: '/nonexistent/global-settings.json', // intentionally absent → warning, not crash
    projectPath,
    debounceMs: opts.debounceMs ?? 50,
  })
  watcher.start()
  return { projectPath }
}

describe('SettingsWatcher', () => {
  it('emits settings.changed within debounce + slack on a real file change', async () => {
    const { projectPath } = startWatchingProjectOnly({ debounceMs: 50 })
    // Wait long enough for fs.watch to attach.
    await new Promise((r) => setTimeout(r, 50))
    writeFileSync(projectPath, '{"theme":"dark"}', 'utf-8')
    await new Promise((r) => setTimeout(r, 200)) // debounce 50ms + generous slack
    const settingsEvents = received.filter((e) => e.type === 'settings.changed')
    expect(settingsEvents.length).toBeGreaterThanOrEqual(1)
    expect((settingsEvents[0]?.payload as { scope: string }).scope).toBe('project')
  })

  it('debounces rapid edits into a single broadcast', async () => {
    const { projectPath } = startWatchingProjectOnly({ debounceMs: 100 })
    await new Promise((r) => setTimeout(r, 50))
    // Burst of writes within the debounce window.
    for (let i = 0; i < 10; i++) {
      writeFileSync(projectPath, `{"v":${i}}`, 'utf-8')
    }
    await new Promise((r) => setTimeout(r, 250))
    const settingsEvents = received.filter((e) => e.type === 'settings.changed')
    // Real fs.watch can emit multiple events for a single write on some
    // platforms; our debounce should collapse the burst to ≤ 2 (one per
    // settle, in case the timer fires more than once).
    expect(settingsEvents.length).toBeLessThanOrEqual(2)
  })

  it('tolerates a missing global-path silently', async () => {
    // The fixture above always points global at a non-existent path; if it
    // crashed, every other test would fail. This test asserts an
    // observable: the watcher still emits project-scope changes.
    const { projectPath } = startWatchingProjectOnly()
    await new Promise((r) => setTimeout(r, 50))
    writeFileSync(projectPath, '{"k":1}', 'utf-8')
    await new Promise((r) => setTimeout(r, 200))
    const settingsEvents = received.filter((e) => e.type === 'settings.changed')
    expect(settingsEvents.length).toBeGreaterThanOrEqual(1)
  })

  it('stop() releases the watcher and no further events fire', async () => {
    const { projectPath } = startWatchingProjectOnly({ debounceMs: 30 })
    await new Promise((r) => setTimeout(r, 50))
    writeFileSync(projectPath, '{"a":1}', 'utf-8')
    await new Promise((r) => setTimeout(r, 100))
    const before = received.filter((e) => e.type === 'settings.changed').length
    watcher?.stop()
    writeFileSync(projectPath, '{"b":2}', 'utf-8')
    await new Promise((r) => setTimeout(r, 200))
    const after = received.filter((e) => e.type === 'settings.changed').length
    expect(after).toBe(before)
  })
})
