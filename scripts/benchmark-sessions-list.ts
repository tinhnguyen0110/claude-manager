/**
 * Sprint 87 T87-BE-5 — Sessions list load time benchmark.
 * Target: p95 < 300ms.
 * Usage: bun ./scripts/benchmark-sessions-list.ts
 */

const BASE = 'http://127.0.0.1:3456'
const ITERS = 10

const endpoints = [
  { label: 'sessions list (default)', url: `${BASE}/api/tracing/sessions?limit=50` },
  { label: 'sessions list (ended)', url: `${BASE}/api/tracing/sessions?status=ended&limit=50` },
  {
    label: 'sessions list (errorsOnly)',
    url: `${BASE}/api/tracing/sessions?errorsOnly=true&limit=50`,
  },
  {
    label: 'sessions list (sortBy=costEstimate)',
    url: `${BASE}/api/tracing/sessions?sortBy=costEstimate&sortDir=desc&limit=50`,
  },
]

function percentile(sorted: number[], p: number): number {
  return sorted[Math.floor(sorted.length * p)] ?? sorted[sorted.length - 1]!
}

async function benchUrl(label: string, url: string): Promise<void> {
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
  const target = 300
  const pass = Number(p95) < target ? '✅' : '❌'
  console.log(
    `${pass} ${label}: avg=${avg}ms p50=${p50}ms p95=${p95}ms (target <${target}ms) min=${times[0]!.toFixed(0)}ms max=${times[times.length - 1]!.toFixed(0)}ms`,
  )
}

async function main() {
  console.log(`Sessions list benchmark — ${ITERS} iterations each`)
  console.log(`Target: p95 < 300ms\n`)
  for (const { label, url } of endpoints) {
    await benchUrl(label, url)
  }
}

main().catch(console.error)
