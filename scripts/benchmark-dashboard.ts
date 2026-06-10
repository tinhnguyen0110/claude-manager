/**
 * Sprint 87 T87-BE-4 — Dashboard load time benchmark.
 * Target: p95 < 500ms for range=7d.
 * Usage: bun ./scripts/benchmark-dashboard.ts
 */

const BASE = 'http://127.0.0.1:3456'
const ITERS = 10
const NOW = Date.now()
const sinceMs7d = NOW - 7 * 24 * 3600 * 1000

const endpoints = [
  { label: 'analytics (30d default)', url: `${BASE}/api/analytics` },
  { label: 'analytics (7d)', url: `${BASE}/api/analytics?sinceMs=${sinceMs7d}` },
  { label: 'analytics/projects (7d)', url: `${BASE}/api/analytics/projects?sinceMs=${sinceMs7d}` },
]

function percentile(sorted: number[], p: number): number {
  return sorted[Math.floor(sorted.length * p)] ?? sorted[sorted.length - 1]!
}

async function benchUrl(label: string, url: string): Promise<void> {
  // warmup
  for (let i = 0; i < 2; i++) {
    try {
      await fetch(url)
    } catch {}
  }
  const times: number[] = []
  for (let i = 0; i < ITERS; i++) {
    const t = performance.now()
    try {
      const res = await fetch(url)
      await res.json()
      times.push(performance.now() - t)
    } catch (err) {
      console.error(`  [ERROR] ${label}: ${(err as Error).message}`)
    }
  }
  if (times.length === 0) return
  times.sort((a, b) => a - b)
  const avg = (times.reduce((s, t) => s + t, 0) / times.length).toFixed(1)
  const p50 = percentile(times, 0.5).toFixed(0)
  const p95 = percentile(times, 0.95).toFixed(0)
  const target = 500
  const pass = Number(p95) < target ? '✅' : '❌'
  console.log(
    `${pass} ${label}: avg=${avg}ms p50=${p50}ms p95=${p95}ms (target <${target}ms) min=${times[0]!.toFixed(0)}ms max=${times[times.length - 1]!.toFixed(0)}ms`,
  )
}

async function main() {
  console.log(`Dashboard benchmark — ${ITERS} iterations each`)
  console.log(`Target: p95 < 500ms\n`)
  for (const { label, url } of endpoints) {
    await benchUrl(label, url)
  }
}

main().catch(console.error)
