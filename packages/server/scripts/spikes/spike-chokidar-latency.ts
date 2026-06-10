/**
 * Spike: chokidar detection latency
 *
 * Measures time from file write completion to chokidar 'change' event firing.
 * Runs 100 iterations for each mode (native inotify + polling fallback).
 * Reports p50/p95/p99/max in ms.
 *
 * Key design note: inotify coalesces rapid consecutive writes into fewer events.
 * This spike uses a 100ms settle gap between iterations to ensure each write
 * generates a distinct event — isolating pure detection latency.
 *
 * Usage: bun run packages/server/scripts/spikes/spike-chokidar-latency.ts
 * Output: stdout table + /tmp/ccm-spike-chokidar-latency-<ts>.json
 */

import chokidar from 'chokidar'
import { writeFileSync, appendFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ITERATIONS = 100
const TIMEOUT_PER_ITER_MS = 5000
const SETTLE_MS = 100 // gap between iters to prevent event coalescing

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

// ─── Percentiles ────────────────────────────────────────────────────────────

function percentile(sorted: number[], p: number): number {
  const idx = Math.ceil((p / 100) * sorted.length) - 1
  return Math.round(sorted[Math.max(0, idx)] ?? 0)
}

function stats(samples: number[]): {
  p50: number
  p95: number
  p99: number
  max: number
  mean: number
} {
  const sorted = [...samples].sort((a, b) => a - b)
  return {
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: Math.round(sorted[sorted.length - 1] ?? 0),
    mean: Math.round(samples.reduce((s, v) => s + v, 0) / samples.length),
  }
}

// ─── Core measurement ────────────────────────────────────────────────────────

async function measureLatency(usePolling: boolean): Promise<{ samples: number[]; error?: string }> {
  const tmpDir = mkdtempSync(join(tmpdir(), 'ccm-spike-latency-'))
  tmpDirs.push(tmpDir)
  const testFile = join(tmpDir, 'test.jsonl')
  writeFileSync(testFile, '') // create file before watching

  const opts = usePolling
    ? { usePolling: true, interval: 50, persistent: false, ignoreInitial: true }
    : { usePolling: false, persistent: false, ignoreInitial: true }

  const watcher = chokidar.watch(testFile, opts)
  await new Promise<void>((res) => watcher.on('ready', res))

  const samples: number[] = []
  // Queue of pending resolve callbacks for sequential iteration
  const pendingResolvers: Array<(ts: bigint) => void> = []

  watcher.on('change', () => {
    const ts = process.hrtime.bigint()
    const resolver = pendingResolvers.shift()
    if (resolver) resolver(ts)
  })

  for (let i = 0; i < ITERATIONS; i++) {
    let detectTs!: bigint
    const detected = new Promise<void>((res) => {
      pendingResolvers.push((ts) => {
        detectTs = ts
        res()
      })
    })

    const writeTs = process.hrtime.bigint()
    appendFileSync(testFile, JSON.stringify({ idx: i, ts: Date.now() }) + '\n')

    try {
      await Promise.race([
        detected,
        new Promise<void>((_, rej) =>
          setTimeout(() => rej(new Error(`Iter ${i} timed out`)), TIMEOUT_PER_ITER_MS),
        ),
      ])
      samples.push(Number(detectTs - writeTs) / 1_000_000)
    } catch (e) {
      await watcher.close()
      rmSync(tmpDir, { recursive: true, force: true })
      tmpDirs.splice(tmpDirs.indexOf(tmpDir), 1)
      return { samples, error: `Failed at iteration ${i}: ${e}` }
    }

    // Wait between iterations to prevent inotify coalescing
    await new Promise((r) => setTimeout(r, SETTLE_MS))
  }

  await watcher.close()
  rmSync(tmpDir, { recursive: true, force: true })
  tmpDirs.splice(tmpDirs.indexOf(tmpDir), 1)
  return { samples }
}

// ─── Main ────────────────────────────────────────────────────────────────────

console.log(`\nSpike: chokidar detection latency — ${ITERATIONS} iterations per mode`)
console.log(`Settle gap: ${SETTLE_MS}ms between iterations (prevents inotify coalescing)\n`)
console.log(`Platform: ${process.platform}  Chokidar: v5`)
console.log(`Note: Linux uses inotify (native); polling uses fs.watchFile\n`)

const results: Record<string, (ReturnType<typeof stats> & { error?: string }) | null> = {}

for (const [label, usePolling] of [
  ['native_inotify', false],
  ['polling_50ms', true],
] as const) {
  process.stdout.write(
    `Running ${label} (usePolling=${usePolling}) — ~${(ITERATIONS * SETTLE_MS) / 1000}s...`,
  )
  try {
    const { samples, error } = await measureLatency(usePolling)
    if (error && samples.length < 10) {
      console.log(` FAILED at sample ${samples.length}: ${error}`)
      results[label] = { p50: -1, p95: -1, p99: -1, max: -1, mean: -1, error }
    } else {
      const s = stats(samples)
      results[label] = { ...s, ...(error ? { error: `partial: ${error}` } : {}) }
      console.log(` done (${samples.length} samples${error ? ', partial' : ''})`)
      console.log(
        `  p50=${s.p50}ms  p95=${s.p95}ms  p99=${s.p99}ms  max=${s.max}ms  mean=${s.mean}ms`,
      )
    }
  } catch (e) {
    console.log(` FAILED: ${e}`)
    results[label] = null
  }
}

console.log('\n─── Summary table ─────────────────────────────────────────────')
console.log('Mode              p50     p95     p99     max     mean')
for (const [mode, s] of Object.entries(results)) {
  if (!s) {
    console.log(`${mode.padEnd(18)} ERROR`)
    continue
  }
  console.log(
    `${mode.padEnd(18)}${String(s.p50).padStart(6)}ms ${String(s.p95).padStart(6)}ms ` +
      `${String(s.p99).padStart(6)}ms ${String(s.max).padStart(6)}ms ${String(s.mean).padStart(6)}ms`,
  )
}

// Recommendation
const native = results['native_inotify']
const polling = results['polling_50ms']
let recommendation: string
let config: Record<string, unknown>

if (!native || native.p50 < 0) {
  recommendation = 'polling_50ms — native inotify unreliable in this environment'
  config = { usePolling: true, interval: 50 }
} else if (native.p99 <= 150) {
  recommendation = 'native_inotify — p99 within 150ms target'
  config = { usePolling: false }
} else {
  recommendation = 'polling_50ms — native inotify p99 exceeds 150ms target'
  config = { usePolling: true, interval: 50 }
}

console.log(`\nRecommended chokidar config: ${recommendation}`)
console.log(`  ${JSON.stringify(config)}`)

// Write JSON result
const timestamp = Date.now()
const outPath = `/tmp/ccm-spike-chokidar-latency-${timestamp}.json`
const output = {
  spike: 'chokidar-latency',
  timestamp,
  platform: process.platform,
  iterations: ITERATIONS,
  settleGapMs: SETTLE_MS,
  results,
  recommendation,
  recommendedConfig: config,
  note: 'inotify coalesces rapid consecutive writes — settle gap required between measurements. T5 watcher should handle coalescing by re-reading from byte_offset cursor on every event.',
}
writeFileSync(outPath, JSON.stringify(output, null, 2))
console.log(`\nResults written: ${outPath}`)
cleanup()
