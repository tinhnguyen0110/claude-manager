/**
 * Spike: file rotation / truncation cursor reset
 *
 * Simulates the file rotation scenario:
 *   Phase A: write 50 lines, advance byte_offset cursor
 *   Phase B: truncate file (shrink, simulating rotation or log rotation)
 *   Phase C: write 5 new lines after truncation
 *
 * Tests:
 *   1. Normal rotation (shrink to ~10 lines worth)
 *   2. Full truncation (file size → 0)
 *
 * Cursor reset detection logic:
 *   On each change event, compare current file size vs last_seen_size.
 *   If currentSize < lastSeenSize → truncation detected → reset cursor to 0.
 *
 * Usage: bun run packages/server/scripts/spikes/spike-file-rotation.ts
 * Output: stdout + /tmp/ccm-spike-file-rotation-<ts>.json
 */

import chokidar from 'chokidar'
import {
  writeFileSync,
  appendFileSync,
  readFileSync,
  statSync,
  mkdtempSync,
  rmSync,
  existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const LINES_BEFORE_ROTATION = 50
const LINES_AFTER_ROTATION = 5
const SETTLE_MS = 1000 // longer settle: inotify coalesces rapid writes, need all events to fire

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

// ─── Cursor state ────────────────────────────────────────────────────────────

interface Cursor {
  byteOffset: number
  lastSeenSize: number
  resetCount: number
  linesRead: number
}

function handleChangeEvent(filePath: string, cursor: Cursor, label: string): void {
  const stats = statSync(filePath)
  const currentSize = stats.size

  // Rotation detection
  if (currentSize < cursor.lastSeenSize) {
    console.log(
      `  [${label}] ROTATION DETECTED: file shrank ${cursor.lastSeenSize} → ${currentSize} bytes. Resetting cursor to 0.`,
    )
    cursor.byteOffset = 0
    cursor.resetCount++
  }

  cursor.lastSeenSize = currentSize

  // Read from cursor position
  const content = readFileSync(filePath, 'utf-8')
  const newContent = content.slice(cursor.byteOffset)
  const lines = newContent.split('\n').filter((l) => l.trim())
  cursor.linesRead += lines.length
  cursor.byteOffset = currentSize

  console.log(
    `  [${label}] change event: size=${currentSize}, read ${lines.length} new lines, total=${cursor.linesRead}`,
  )
}

// ─── Test runner ─────────────────────────────────────────────────────────────

async function runRotationTest(
  label: string,
  truncateToSize: number, // 0 = full truncation; >0 = partial truncation
): Promise<{
  success: boolean
  resetCount: number
  totalLinesRead: number
  details: string
}> {
  const tmpDir = mkdtempSync(join(tmpdir(), 'ccm-spike-rot-'))
  tmpDirs.push(tmpDir)
  const testFile = join(tmpDir, 'rotate.jsonl')
  writeFileSync(testFile, '')

  const cursor: Cursor = { byteOffset: 0, lastSeenSize: 0, resetCount: 0, linesRead: 0 }

  const watcher = chokidar.watch(testFile, {
    usePolling: false,
    persistent: false,
    ignoreInitial: true,
    alwaysStat: true,
  })

  await new Promise<void>((res) => watcher.on('ready', res))

  watcher.on('change', () => handleChangeEvent(testFile, cursor, label))

  // Phase A: write 50 lines (with gaps so events fire for each and cursor catches up)
  console.log(
    `  [${label}] Writing ${LINES_BEFORE_ROTATION} lines (with 50ms gaps to advance cursor)...`,
  )
  for (let i = 0; i < LINES_BEFORE_ROTATION; i++) {
    appendFileSync(testFile, JSON.stringify({ phase: 'A', line: i, ts: Date.now() }) + '\n')
    await new Promise((r) => setTimeout(r, 50)) // gap: let event fire + cursor advance per line
  }
  await new Promise((r) => setTimeout(r, SETTLE_MS))

  const sizeAfterPhaseA = statSync(testFile).size
  console.log(
    `  [${label}] After phase A: file=${sizeAfterPhaseA} bytes, cursor=${cursor.byteOffset}`,
  )

  // Phase B: truncate file
  if (truncateToSize === 0) {
    // Full truncation
    writeFileSync(testFile, '')
    console.log(`  [${label}] Truncated to 0 bytes (full rotation)`)
  } else {
    // Partial truncation: keep first N bytes
    const content = readFileSync(testFile, 'utf-8')
    const truncated = content.slice(0, truncateToSize)
    writeFileSync(testFile, truncated)
    console.log(`  [${label}] Truncated from ${sizeAfterPhaseA} to ${truncateToSize} bytes`)
  }

  await new Promise((r) => setTimeout(r, SETTLE_MS))

  // Phase C: write 5 new lines after rotation
  console.log(`  [${label}] Writing ${LINES_AFTER_ROTATION} lines post-rotation...`)
  for (let i = 0; i < LINES_AFTER_ROTATION; i++) {
    appendFileSync(testFile, JSON.stringify({ phase: 'C', line: i, ts: Date.now() }) + '\n')
    await new Promise((r) => setTimeout(r, 20))
  }
  await new Promise((r) => setTimeout(r, SETTLE_MS))

  await watcher.close()
  rmSync(tmpDir, { recursive: true, force: true })
  tmpDirs.splice(tmpDirs.indexOf(tmpDir), 1)

  const expectedReset = 1
  const success = cursor.resetCount >= expectedReset
  return {
    success,
    resetCount: cursor.resetCount,
    totalLinesRead: cursor.linesRead,
    details: `reset_count=${cursor.resetCount}, lines_read=${cursor.linesRead} (phase_A=${LINES_BEFORE_ROTATION}, phase_C=${LINES_AFTER_ROTATION})`,
  }
}

// ─── Main ────────────────────────────────────────────────────────────────────

console.log('\nSpike: file rotation / truncation cursor reset\n')

// Approximate byte size of 10 lines of our JSON
const sampleLine = JSON.stringify({ phase: 'A', line: 0, ts: Date.now() }) + '\n'
const approxTenLines = sampleLine.length * 10

console.log('Test 1: partial truncation (shrink to ~10 lines)')
const t1 = await runRotationTest('partial', approxTenLines)
console.log(`  Result: ${t1.success ? '✓ PASS' : '✗ FAIL'} — ${t1.details}\n`)

console.log('Test 2: full truncation (file size → 0)')
const t2 = await runRotationTest('full_zero', 0)
console.log(`  Result: ${t2.success ? '✓ PASS' : '✗ FAIL'} — ${t2.details}`)

console.log('\n─── Summary ───────────────────────────────────────────────────')
console.log(`Partial truncation cursor reset: ${t1.success ? 'YES' : 'NO'}`)
console.log(`Full truncation cursor reset:    ${t2.success ? 'YES' : 'NO'}`)
console.log('\nCursor reset logic:')
console.log(
  '  On change event: if file.size < cursor.lastSeenSize → truncation → reset byteOffset to 0',
)
console.log('  Store last_seen_size in file_cursors table for persistence across restarts')

cleanup()

// Output JSON
const timestamp = Date.now()
const outPath = `/tmp/ccm-spike-file-rotation-${timestamp}.json`
const output = {
  spike: 'file-rotation',
  timestamp,
  platform: process.platform,
  linesBeforeRotation: LINES_BEFORE_ROTATION,
  linesAfterRotation: LINES_AFTER_ROTATION,
  test1_partialTruncation: t1,
  test2_fullTruncation: t2,
  conclusion:
    'Rotation detected by comparing currentSize < lastSeenSize. Reset cursor to 0. last_seen_size persisted in file_cursors table.',
}
writeFileSync(outPath, JSON.stringify(output, null, 2))
console.log(`\nResults written: ${outPath}`)
