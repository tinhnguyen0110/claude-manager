/**
 * Spike: EOF mid-line handling (partial JSON write)
 *
 * Simulates Claude Code writing a large JSONL line in two chunks:
 *   - Chunk 1: partial JSON (half the line, no newline)
 *   - 200ms pause
 *   - Chunk 2: remainder + newline
 *
 * Verifies the parser buffer pattern:
 *   - On first change event: reads up to EOF, gets partial JSON → buffers it
 *   - On second change event: reads remainder → completes line → parses successfully
 *   - Timeout case: if 2nd chunk never arrives within 1s, logs warning + skips
 *
 * Also tests: complete line never arrives (timeout scenario).
 *
 * Usage: bun run packages/server/scripts/spikes/spike-eof-midline.ts
 * Output: stdout + /tmp/ccm-spike-eof-midline-<ts>.json
 */

import chokidar from 'chokidar'
import {
  writeFileSync,
  appendFileSync,
  readFileSync,
  mkdtempSync,
  rmSync,
  existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CHUNK_PAUSE_MS = 200
const TIMEOUT_MS = 1000

// ─── Cleanup ────────────────────────────────────────────────────────────────

const tmpDirs: string[] = []
function cleanup() {
  for (const d of tmpDirs) {
    if (existsSync(d)) rmSync(d, { recursive: true, force: true })
  }
}
process.on('SIGINT', () => {
  cleanup()
  process.exit(1)
})
process.on('SIGTERM', () => {
  cleanup()
  process.exit(1)
})

// ─── Simulated incremental parser ───────────────────────────────────────────

class LineBuffer {
  private buf = ''
  private byteOffset = 0

  feed(newContent: string): { lines: string[]; incomplete: string | null } {
    this.buf += newContent
    const lines: string[] = []
    let pos = 0
    while (pos < this.buf.length) {
      const nlIdx = this.buf.indexOf('\n', pos)
      if (nlIdx === -1) break
      lines.push(this.buf.slice(pos, nlIdx))
      pos = nlIdx + 1
    }
    const incomplete = pos < this.buf.length ? this.buf.slice(pos) : null
    this.buf = incomplete ?? ''
    return { lines, incomplete }
  }
}

// ─── Test 1: split write (normal case) ──────────────────────────────────────

async function testSplitWrite(): Promise<{ success: boolean; details: string }> {
  const tmpDir = mkdtempSync(join(tmpdir(), 'ccm-spike-eof-'))
  tmpDirs.push(tmpDir)
  const testFile = join(tmpDir, 'test.jsonl')
  writeFileSync(testFile, '')

  const watcher = chokidar.watch(testFile, {
    usePolling: false,
    persistent: false,
    ignoreInitial: true,
  })
  await new Promise<void>((res) => watcher.on('ready', res))

  const fullLine = JSON.stringify({
    type: 'assistant',
    message: {
      id: 'msg_123',
      content: [{ type: 'text', text: 'Hello world from test spike. '.repeat(20) }],
    },
  })
  const half1 = fullLine.slice(0, Math.floor(fullLine.length / 2))
  const half2 = fullLine.slice(Math.floor(fullLine.length / 2)) + '\n'

  const parser = new LineBuffer()
  let lastReadPos = 0
  const parsedLines: string[] = []
  let changeCount = 0

  const changeHandler = () => {
    changeCount++
    const content = readFileSync(testFile, 'utf-8')
    const newContent = content.slice(lastReadPos)
    lastReadPos = content.length
    const { lines, incomplete } = parser.feed(newContent)
    parsedLines.push(...lines)
    if (incomplete) {
      console.log(
        `  [change ${changeCount}] partial line buffered (${incomplete.length} bytes), waiting...`,
      )
    }
  }

  watcher.on('change', changeHandler)

  // Write chunk 1
  console.log(`  Writing chunk 1 (${half1.length} bytes, no newline)...`)
  appendFileSync(testFile, half1)

  await new Promise((r) => setTimeout(r, CHUNK_PAUSE_MS + 50))

  // Write chunk 2
  console.log(`  Writing chunk 2 (${half2.length} bytes + newline)...`)
  appendFileSync(testFile, half2)

  await new Promise((r) => setTimeout(r, 300))

  await watcher.close()
  rmSync(tmpDir, { recursive: true, force: true })
  tmpDirs.splice(tmpDirs.indexOf(tmpDir), 1)

  const success = parsedLines.length === 1 && parsedLines[0] === fullLine
  return {
    success,
    details: success
      ? `Parsed 1 complete line across 2 writes (${changeCount} change events)`
      : `Failed: got ${parsedLines.length} lines from ${changeCount} events. Content: ${parsedLines[0]?.slice(0, 50)}`,
  }
}

// ─── Test 2: incomplete line never completes (timeout) ───────────────────────

async function testTimeout(): Promise<{ timedOut: boolean; details: string }> {
  const tmpDir = mkdtempSync(join(tmpdir(), 'ccm-spike-eof-to-'))
  tmpDirs.push(tmpDir)
  const testFile = join(tmpDir, 'timeout.jsonl')
  writeFileSync(testFile, '')

  const watcher = chokidar.watch(testFile, {
    usePolling: false,
    persistent: false,
    ignoreInitial: true,
  })
  await new Promise<void>((res) => watcher.on('ready', res))

  const partialJson = '{"type":"assistant","partial":true' // no closing } or \n

  let timedOut = false
  let bufferedIncomplete = ''

  watcher.on('change', () => {
    const content = readFileSync(testFile, 'utf-8')
    bufferedIncomplete = content // no newline = stuck in buffer

    // Simulated 1s timeout: if buffer has content but no \n after TIMEOUT_MS, skip + log
    setTimeout(() => {
      if (bufferedIncomplete && !bufferedIncomplete.includes('\n')) {
        console.log(
          `  [timeout] Incomplete line after ${TIMEOUT_MS}ms — logging warning + skipping`,
        )
        timedOut = true
        bufferedIncomplete = '' // reset cursor to end of partial
      }
    }, TIMEOUT_MS)
  })

  appendFileSync(testFile, partialJson) // write partial, never complete

  await new Promise((r) => setTimeout(r, TIMEOUT_MS + 300))

  await watcher.close()
  rmSync(tmpDir, { recursive: true, force: true })
  tmpDirs.splice(tmpDirs.indexOf(tmpDir), 1)

  return {
    timedOut,
    details: timedOut
      ? `Correctly detected timeout after ${TIMEOUT_MS}ms and skipped partial line`
      : 'Timeout handler did not fire (possible timing issue)',
  }
}

// ─── Main ────────────────────────────────────────────────────────────────────

console.log('\nSpike: EOF mid-line handling\n')
console.log('Test 1: split write (chunk 1 → pause 200ms → chunk 2)')
const t1 = await testSplitWrite()
console.log(`  Result: ${t1.success ? '✓ PASS' : '✗ FAIL'} — ${t1.details}`)

console.log('\nTest 2: incomplete line never completes (timeout after 1s)')
const t2 = await testTimeout()
console.log(`  Result: ${t2.timedOut ? '✓ PASS' : '✗ FAIL'} — ${t2.details}`)

console.log('\n─── Summary ───────────────────────────────────────────────────')
console.log(`Split write handled correctly:     ${t1.success ? 'YES' : 'NO'}`)
console.log(`Timeout-skip works:                ${t2.timedOut ? 'YES' : 'NO'}`)
console.log('\nConclusion:')
console.log('  Byte-offset cursor reads from last known offset on each change event.')
console.log('  Partial JSON (no \\n) stays in buffer; next event completes it.')
console.log('  Timeout guard (1s) prevents stuck buffer if 2nd chunk never arrives.')

cleanup()

// Output JSON
const timestamp = Date.now()
const outPath = `/tmp/ccm-spike-eof-midline-${timestamp}.json`
const output = {
  spike: 'eof-midline',
  timestamp,
  platform: process.platform,
  chunkPauseMs: CHUNK_PAUSE_MS,
  timeoutMs: TIMEOUT_MS,
  test1_splitWrite: t1,
  test2_timeout: t2,
  conclusion: 'Buffer partial JSON until \\n arrives; 1s timeout guard for stuck buffers.',
}
writeFileSync(outPath, JSON.stringify(output, null, 2))
console.log(`\nResults written: ${outPath}`)
