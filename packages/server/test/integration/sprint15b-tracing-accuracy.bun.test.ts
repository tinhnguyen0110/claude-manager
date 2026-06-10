/**
 * Sprint 15B Track B — Tracing accuracy integration tests (T15B-B1+B2+B3+B4).
 *
 * Implemented by tester after BE signals T15B-B1+B2+B3 complete.
 *
 * Real fixture: f5070489-3cde-4574-b156-c929f473898e.jsonl (3437 lines, active session)
 * Ground truth (JSONL phase-0, 2026-05-03):
 *   Bash: 388, Edit: 175, Read: 134, SendMessage: 47, TaskUpdate: 44
 *   tool_results (output source): 894
 *   cwd: /home/watercry/Disk_C/Data/Tinhdev/ClaudeManager
 *
 * T15B-B1: sessions.project_path populated from JSONL cwd
 * T15B-B2: tool_calls.output captured from PostToolUse tool_result content
 * T15B-B3: hook_event column discriminates PreToolUse vs PostToolUse
 * T15B-B4: CCM count reconciliation — CCM counts within ±5% of JSONL ground truth
 *
 * Note: agents.bun.test.ts (T15B-B5) uses same fixture but tests new endpoints.
 * This file focuses exclusively on tracing accuracy fixes B1-B4.
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, mkdirSync, copyFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'
import { eq, and } from 'drizzle-orm'
import pino from 'pino'
import { createDb, type CcmDb } from '../../src/db/index.js'
import { clearRateLimitStore } from '../../src/middleware/rate-limit.js'
import { parseIncremental } from '../../src/tracing/parser/jsonl-incremental.js'
import { routeLine } from '../../src/tracing/parser/line-router.js'
import { coldStartCatchup } from '../../src/tracing/sync/cold-start-catchup.js'
import { sessions, toolCalls } from '../../src/db/schema.js'

// ─── Fixture ──────────────────────────────────────────────────────────────────

const SESSION_ID = 'f5070489-3cde-4574-b156-c929f473898e'
const FIXTURE_JSONL = join(
  homedir(),
  '.claude',
  'projects',
  '-home-watercry-Disk-C-Data-Tinhdev-ClaudeManager',
  `${SESSION_ID}.jsonl`,
)
const HAS_FIXTURE = existsSync(FIXTURE_JSONL)
const SKIP_MSG = !HAS_FIXTURE ? `Fixture not found at ${FIXTURE_JSONL}` : null

// Ground truth — snapshot computed at test setup from REAL JSONL (live fixture).
// Sprint 16 T16-debt-1 + retry: live JSONL grows during active dev sessions, so
// hardcoded GT counts go stale. We parse the file at beforeAll() time for a fresh
// snapshot, then assert ±5% delta against THAT snapshot. This catches ingest
// pipeline bugs (Sprint 15A dogfood discrepancy) without flaking on live growth.
const GT: {
  bash: number
  edit: number
  read: number
  sendMessage: number
  taskUpdate: number
  toolResults: number
  cwd: string
} = {
  bash: 0,
  edit: 0,
  read: 0,
  sendMessage: 0,
  taskUpdate: 0,
  toolResults: 0,
  cwd: '/home/watercry/Disk_C/Data/Tinhdev/ClaudeManager',
}

function snapshotGroundTruthFromJsonl(jsonlPath: string): void {
  const content = readFileSync(jsonlPath, 'utf-8')
  let bash = 0
  let edit = 0
  let read = 0
  let sendMessage = 0
  let taskUpdate = 0
  let toolResults = 0
  for (const line of content.split('\n')) {
    if (!line) continue
    try {
      const ev = JSON.parse(line)
      if (ev.type === 'assistant') {
        const content = ev.message?.content
        if (Array.isArray(content)) {
          for (const c of content) {
            if (c?.type === 'tool_use') {
              if (c.name === 'Bash') bash++
              else if (c.name === 'Edit') edit++
              else if (c.name === 'Read') read++
              else if (c.name === 'SendMessage') sendMessage++
              else if (c.name === 'TaskUpdate') taskUpdate++
            }
          }
        }
      } else if (ev.type === 'user') {
        const content = ev.message?.content
        if (Array.isArray(content)) {
          for (const c of content) {
            if (c?.type === 'tool_result') toolResults++
          }
        }
      }
    } catch {
      // skip malformed line
    }
  }
  GT.bash = bash
  GT.edit = edit
  GT.read = read
  GT.sendMessage = sendMessage
  GT.taskUpdate = taskUpdate
  GT.toolResults = toolResults
}

// ─── Test setup ───────────────────────────────────────────────────────────────

let tmp: string
let dbHandle: ReturnType<typeof createDb>
let db: CcmDb

beforeEach(() => {
  clearRateLimitStore()
  if (!HAS_FIXTURE) return
  tmp = mkdtempSync(join(tmpdir(), 'ccm-15b-accuracy-'))
  dbHandle = createDb(':memory:')
  db = dbHandle.db
  // GT snapshot is taken INSIDE runColdStart() from the COPY (not from the
  // live FIXTURE_JSONL), so GT and CCM always process exactly the same bytes.
  // Avoids TOCTOU race: FIXTURE_JSONL grows between beforeEach and copyFileSync.
})

afterEach(() => {
  if (!HAS_FIXTURE) return
  dbHandle?.close()
  if (tmp) rmSync(tmp, { recursive: true, force: true })
})

async function runColdStart() {
  const projectsDir = join(tmp, 'projects')
  mkdirSync(projectsDir, { recursive: true })
  const dest = join(projectsDir, `${SESSION_ID}.jsonl`)
  copyFileSync(FIXTURE_JSONL, dest)
  // Snapshot GT from the COPY — exactly the bytes cold-start will process.
  // Must be here (not in beforeEach) to avoid TOCTOU: FIXTURE_JSONL is a live
  // active session file that grows between beforeEach() and this copy.
  snapshotGroundTruthFromJsonl(dest)
  return coldStartCatchup({
    rootDir: projectsDir,
    db,
    parser: parseIncremental,
    router: routeLine,
    logger: pino({ level: 'silent' }),
  })
}

// ─── T15B-B1: project_path ───────────────────────────────────────────────────

describe('T15B-B1 — sessions.project_path populated from JSONL cwd', () => {
  it('project_path equals most-common cwd after cold-start', async () => {
    if (SKIP_MSG) {
      console.log(`  skip: ${SKIP_MSG}`)
      return
    }
    await runColdStart()
    const session = db.select().from(sessions).where(eq(sessions.id, SESSION_ID)).get()
    expect(session, 'Session should exist in DB').toBeTruthy()
    expect(session!.projectPath, 'project_path must be non-null after T15B-B1 fix').not.toBeNull()
    expect(session!.projectPath).toBe(GT.cwd)
  })
})

// ─── T15B-B2: output capture ─────────────────────────────────────────────────

describe('T15B-B2 — tool_calls.output captured from PostToolUse tool_results', () => {
  it('≥80% of completed tool_calls have non-null output', async () => {
    if (SKIP_MSG) {
      console.log(`  skip: ${SKIP_MSG}`)
      return
    }
    await runColdStart()
    const completed = db
      .select()
      .from(toolCalls)
      .where(and(eq(toolCalls.sessionId, SESSION_ID), eq(toolCalls.status, 'success')))
      .all()
    expect(completed.length).toBeGreaterThan(0)
    const withOutput = completed.filter((tc) => tc.output !== null && tc.output !== undefined)
    const frac = withOutput.length / completed.length
    console.log(
      `  [B2] completed=${completed.length}, with_output=${withOutput.length} (${(frac * 100).toFixed(1)}%)`,
    )
    expect(
      frac,
      `Only ${(frac * 100).toFixed(1)}% have output — expected ≥80%`,
    ).toBeGreaterThanOrEqual(0.8)
  })
})

// ─── T15B-B3: hook_event column ──────────────────────────────────────────────

describe('T15B-B3 — hook_event column discriminates PreToolUse vs PostToolUse', () => {
  it('hook_event in {PreToolUse, PostToolUse, null}; PreToolUse rows exist', async () => {
    if (SKIP_MSG) {
      console.log(`  skip: ${SKIP_MSG}`)
      return
    }
    await runColdStart()
    const all = db.select().from(toolCalls).where(eq(toolCalls.sessionId, SESSION_ID)).all()
    expect(all.length).toBeGreaterThan(0)
    const invalid = all.filter(
      (tc) =>
        tc.hookEvent !== null && tc.hookEvent !== 'PreToolUse' && tc.hookEvent !== 'PostToolUse',
    )
    expect(invalid, `Invalid hook_event values: ${invalid.map((tc) => tc.hookEvent)}`).toHaveLength(
      0,
    )
    const pre = all.filter((tc) => tc.hookEvent === 'PreToolUse')
    const post = all.filter((tc) => tc.hookEvent === 'PostToolUse')
    console.log(
      `  [B3] pre=${pre.length}, post=${post.length}, null=${all.filter((tc) => tc.hookEvent === null).length}`,
    )
    expect(pre.length, 'Must have PreToolUse rows (from assistant tool_use lines)').toBeGreaterThan(
      0,
    )
  })
})

// ─── T15B-B4: count reconciliation ───────────────────────────────────────────

describe('T15B-B4 — CCM count reconciliation vs JSONL ground truth (±5%)', () => {
  it('Bash/Edit/Read counts within ±5% of JSONL ground truth after fixes', async () => {
    if (SKIP_MSG) {
      console.log(`  skip: ${SKIP_MSG}`)
      return
    }
    await runColdStart()

    const all = db.select().from(toolCalls).where(eq(toolCalls.sessionId, SESSION_ID)).all()
    const cnt = (name: string) => all.filter((tc) => tc.toolName === name).length
    const ccmBash = cnt('Bash'),
      ccmEdit = cnt('Edit'),
      ccmRead = cnt('Read')

    console.log(`  [B4] CCM vs JSONL:`)
    console.log(
      `    Bash: CCM=${ccmBash} GT=${GT.bash} (${((ccmBash / GT.bash - 1) * 100).toFixed(1)}%)`,
    )
    console.log(
      `    Edit: CCM=${ccmEdit} GT=${GT.edit} (${((ccmEdit / GT.edit - 1) * 100).toFixed(1)}%)`,
    )
    console.log(
      `    Read: CCM=${ccmRead} GT=${GT.read} (${((ccmRead / GT.read - 1) * 100).toFixed(1)}%)`,
    )

    // T16-debt-1 retry: ground truth NOW snapshot at beforeEach() from live JSONL,
    // so we compare CCM ingest against THE SAME bytes the test just copied.
    // Tighter tolerance ±5% sufficient (was ±10% workaround, no longer needed).
    const tol = 0.05
    for (const [name, ccm, gt] of [
      ['Bash', ccmBash, GT.bash],
      ['Edit', ccmEdit, GT.edit],
      ['Read', ccmRead, GT.read],
    ] as const) {
      expect(ccm, `${name}: ${ccm} < floor ${Math.floor(gt * (1 - tol))}`).toBeGreaterThanOrEqual(
        Math.floor(gt * (1 - tol)),
      )
      expect(ccm, `${name}: ${ccm} > ceil ${Math.ceil(gt * (1 + tol))}`).toBeLessThanOrEqual(
        Math.ceil(gt * (1 + tol)),
      )
    }
  })

  it('B4 diagnosis — hook_event breakdown reveals double-count vs miss pattern', async () => {
    /**
     * Sprint 15A dogfood found: Read CCM=61 vs JSONL=233, Edit CCM=81 vs JSONL=37, Bash CCM=387 vs JSONL=479.
     * After T15B-B2/B3 fixes:
     *   - PostToolUse rows update output field on existing PreToolUse rows (no duplication)
     *   - If Post > 0 AND Pre+Post ≈ 2×GT → double-count still present
     *   - If Pre ≈ GT → correct (Post updates output field only)
     */
    if (SKIP_MSG) {
      console.log(`  skip: ${SKIP_MSG}`)
      return
    }
    await runColdStart()

    const all = db.select().from(toolCalls).where(eq(toolCalls.sessionId, SESSION_ID)).all()
    const pre = all.filter((tc) => tc.hookEvent === 'PreToolUse').length
    const post = all.filter((tc) => tc.hookEvent === 'PostToolUse').length
    const total = all.length
    const gtTotal = GT.bash + GT.edit + GT.read + 87 + GT.sendMessage + GT.taskUpdate + 17 + 2 // ~900

    console.log(`  [B4 DIAG] total=${total}, pre=${pre}, post=${post}, GT_total≈${gtTotal}`)
    const ratio = pre / gtTotal
    if (ratio > 1.4) {
      console.log(
        `  [B4 DIAG] PATTERN: Double-count (Pre${pre} ≈ ${(ratio * 100).toFixed(0)}% of GT). Both Pre+Post creating rows.`,
      )
    } else if (ratio < 0.6) {
      console.log(
        `  [B4 DIAG] PATTERN: Under-count (Pre${pre} = ${(ratio * 100).toFixed(0)}% of GT). Possible subagent misattribution.`,
      )
    } else {
      console.log(
        `  [B4 DIAG] PATTERN: Near expected range (${(ratio * 100).toFixed(0)}%). Fixes landed correctly.`,
      )
    }

    // Diagnostic passes regardless — provides evidence for architect
    expect(total).toBeGreaterThan(0)
  })
})
