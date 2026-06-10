/**
 * Sprint 77 T77-BE-4 (scope update) — Full-disk backfill of ExitPlanMode plans.
 *
 * Iterates ALL JSONL files in ~/.claude/projects/ (no mtime filter).
 * Inserts plans rows with source='ExitPlanMode'. Idempotent (ON CONFLICT DO NOTHING).
 *
 * Usage: bun ./scripts/backfill-exit-plan-mode.ts
 *
 * Logs progress every 1000 lines for visibility on large JSONL files.
 */

import { existsSync, readdirSync, statSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { eq, sql } from '../packages/server/node_modules/drizzle-orm/index.js'
import { createDb } from '../packages/server/src/db/index.js'
import { plans } from '../packages/server/src/db/schema.js'
import { extractExitPlanMode } from '../packages/server/src/tracing/parser/shapes/exit-plan-mode.js'

interface ExtractedPlan {
  id: string
  sessionId: string
  content: string
  planFilePath: string | null
  source: 'ExitPlanMode'
  createdAt: number
}

function parseJSONLForExitPlanMode(
  jsonlPath: string,
  sessionId: string,
  onProgress: (linesProcessed: number) => void,
): ExtractedPlan[] {
  const results: ExtractedPlan[] = []
  let content: string
  try {
    content = readFileSync(jsonlPath, 'utf-8')
  } catch {
    return []
  }

  const rawLines = content.split('\n')
  let linesProcessed = 0

  for (const rawLine of rawLines) {
    const line = rawLine.trim()
    linesProcessed++
    if (linesProcessed % 1000 === 0) onProgress(linesProcessed)
    if (!line) continue

    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(line) as Record<string, unknown>
    } catch {
      continue
    }

    if (parsed['type'] !== 'assistant') continue
    const msg = parsed['message']
    if (typeof msg !== 'object' || msg === null) continue
    const messageContent = (msg as Record<string, unknown>)['content']
    if (!Array.isArray(messageContent)) continue

    const lineTimestamp =
      typeof parsed['timestamp'] === 'string' ? new Date(parsed['timestamp']).getTime() : Date.now()

    for (const item of messageContent) {
      if (typeof item !== 'object' || item === null) continue
      const plan = extractExitPlanMode(item as Record<string, unknown>, sessionId, lineTimestamp)
      if (plan !== null) results.push(plan)
    }
  }
  return results
}

function collectAllJsonlFiles(projectsDir: string): Array<{ path: string; sessionId: string }> {
  const files: Array<{ path: string; sessionId: string }> = []
  try {
    for (const entry of readdirSync(projectsDir)) {
      const entryPath = join(projectsDir, entry)
      try {
        const stat = statSync(entryPath)
        if (stat.isDirectory()) {
          // Session directory — scan for .jsonl files inside
          for (const file of readdirSync(entryPath)) {
            if (!file.endsWith('.jsonl')) continue
            const filePath = join(entryPath, file)
            const sessionId = file.replace('.jsonl', '')
            files.push({ path: filePath, sessionId })
          }
        } else if (entry.endsWith('.jsonl')) {
          // Top-level .jsonl file
          const sessionId = entry.replace('.jsonl', '')
          files.push({ path: entryPath, sessionId })
        }
      } catch {
        continue
      }
    }
  } catch (err) {
    console.error('Error scanning projects dir:', (err as Error).message)
  }
  return files
}

async function main() {
  const dbPath = join(process.env.HOME ?? '~', '.ccm/data/ccm.db')
  const projectsDir = join(process.env.HOME ?? '~', '.claude/projects')

  if (!existsSync(dbPath)) {
    console.error(`DB not found: ${dbPath}`)
    process.exit(1)
  }
  if (!existsSync(projectsDir)) {
    console.error(`Projects dir not found: ${projectsDir}`)
    process.exit(1)
  }

  const { db, close } = createDb(dbPath)
  const allFiles = collectAllJsonlFiles(projectsDir)

  console.log(`Full-disk backfill: found ${allFiles.length} JSONL files`)
  console.log(`Progress logged every 1000 lines per file.\n`)

  let filesScanned = 0
  let totalLinesProcessed = 0
  let filesWithPlans = 0
  let plansInserted = 0
  let plansSkipped = 0
  let errors = 0

  for (const { path, sessionId } of allFiles) {
    filesScanned++
    let fileLines = 0
    try {
      const extracted = parseJSONLForExitPlanMode(path, sessionId, (n) => {
        fileLines = n
        totalLinesProcessed += 1000
        process.stdout.write(
          `  ${sessionId.slice(0, 8)}... line ${n} | total files=${filesScanned}/${allFiles.length}\r`,
        )
      })
      totalLinesProcessed += fileLines % 1000

      if (extracted.length === 0) continue
      filesWithPlans++

      const maxVersionRow = db
        .select({ maxV: sql<number | null>`MAX(${plans.version})` })
        .from(plans)
        .where(eq(plans.sessionId, sessionId))
        .get()
      let nextVersion = Number(maxVersionRow?.maxV ?? 0) + 1

      let sessionInserted = 0
      let sessionSkipped = 0

      for (const plan of extracted) {
        try {
          const exists = db.select({ id: plans.id }).from(plans).where(eq(plans.id, plan.id)).get()

          if (exists) {
            sessionSkipped++
          } else {
            db.insert(plans)
              .values({
                id: plan.id,
                sessionId: plan.sessionId,
                content: plan.content,
                planFilePath: plan.planFilePath,
                source: plan.source,
                createdAt: plan.createdAt,
                version: nextVersion,
              })
              .onConflictDoNothing()
              .run()
            sessionInserted++
            nextVersion++
          }
        } catch (err) {
          errors++
          console.error(`  [PLAN ERROR] ${plan.id}: ${(err as Error).message}`)
        }
      }

      plansInserted += sessionInserted
      plansSkipped += sessionSkipped

      if (sessionInserted > 0) {
        console.log(
          `  ${sessionId.slice(0, 8)}... → ${extracted.length} found, ${sessionInserted} inserted, ${sessionSkipped} skipped`,
        )
      }
    } catch (err) {
      errors++
      console.error(`  [FILE ERROR] ${sessionId.slice(0, 8)}...: ${(err as Error).message}`)
    }
  }

  close()

  console.log('\n=== Full-disk backfill complete ===')
  console.log(`Files scanned:           ${filesScanned}`)
  console.log(`Total lines processed:   ~${totalLinesProcessed.toLocaleString()}`)
  console.log(`Files with plans:        ${filesWithPlans}`)
  console.log(`Plans inserted (new):    ${plansInserted}`)
  console.log(`Plans skipped (existed): ${plansSkipped}`)
  console.log(`Errors:                  ${errors}`)
}

main().catch((err) => {
  console.error('Fatal:', err)
  process.exit(1)
})
