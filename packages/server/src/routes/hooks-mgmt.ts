// Hooks management CRUD — Sprint 4 / T22.
// Sprint 9: drift detection + sync endpoints added.
// Drives Screen 6 (Hook Manager) — list / create / update / delete hook
// definitions + per-scope instances.

import type { Context, Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { homedir } from 'node:os'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { writeFileSync, unlinkSync, chmodSync, existsSync, mkdirSync, renameSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import {
  HookDefinitionCreate,
  HookDeleteQuery,
  HookListQuery,
  HookUpdate,
  type HookDefinitionCreate as HookDefinitionCreateT,
  type HookUpdate as HookUpdateT,
} from '@ccm/contracts'
import { hookDefinitions, hookInstances } from '../db/schema.js'
import type { CcmDb } from '../db/index.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'
import { readSettingsJson, SettingsParseError } from '../settings/reader.js'
import { writeSettingsJson } from '../settings/writer.js'

function ok<T>(c: Context, data: T, status: 200 | 201 = 200) {
  return c.json({ success: true as const, data }, status)
}

export interface HookMgmtOpts {
  /** Override CWD for settings.json reads (test isolation). */
  cwd?: string
  /** Override home for settings.json reads (test isolation). */
  home?: string
}

export function mountHookManagementRoutes(app: Hono, opts: HookMgmtOpts = {}): void {
  const ioOpts = () => {
    const out: { cwd?: string; home?: string } = {}
    if (opts.cwd !== undefined) out.cwd = opts.cwd
    if (opts.home !== undefined) out.home = opts.home
    return out
  }
  const auth = bearerAuth()
  const limit = rateLimit()

  // ── GET /api/hooks ─────────────────────────────────────────────────────
  app.get('/api/hooks', auth, limit, validateRequest('query', HookListQuery), (c) => {
    const q = getValidated<{ scope?: string; builtinOnly: boolean }>(c, 'query')
    const db = c.get('db')

    let defs = db.select().from(hookDefinitions).all()
    if (q.builtinOnly) defs = defs.filter((d) => d.isBuiltin === true)

    const insts = q.scope
      ? db.select().from(hookInstances).where(eq(hookInstances.scope, q.scope)).all()
      : db.select().from(hookInstances).all()

    return ok(c, {
      definitions: defs.map(toDefinition),
      instances: insts.map(toInstance),
    })
  })

  // ── POST /api/hooks ────────────────────────────────────────────────────
  // Sprint 10 addition: if executionType==='script' && payloadTemplate is non-empty,
  // atomically deploy the script to ~/.ccm/hooks/custom-<id>.sh after DB insert.
  // Rollback DB row if disk write fails (transactional integrity).
  app.post('/api/hooks', auth, limit, validateRequest('json', HookDefinitionCreate), (c) => {
    const body = getValidated<HookDefinitionCreateT>(c, 'json')
    const db = c.get('db')
    const id = `hd_${crypto.randomUUID()}`
    const createdAt = Date.now()
    db.insert(hookDefinitions)
      .values({
        id,
        name: body.name,
        description: body.description ?? null,
        triggerEvent: body.triggerEvent,
        triggerMatcher: body.triggerMatcher ?? null,
        executionType: body.executionType,
        actionType: body.actionType,
        conditionSchema: body.conditionSchema ?? null,
        payloadTemplate: body.payloadTemplate ?? null,
        isBuiltin: false,
        createdAt,
      })
      .run()

    // Deploy script to disk if this is a script-type hook with content
    let scriptPath: string | undefined
    if (
      body.executionType === 'script' &&
      body.payloadTemplate &&
      body.payloadTemplate.trim().length > 0
    ) {
      const homeDir = opts.home ?? homedir()
      const hooksDir = resolve(homeDir, '.ccm', 'hooks')
      const targetPath = resolve(hooksDir, `custom-${id}.sh`)

      // Defense: ensure computed path is strictly inside hooksDir
      if (!targetPath.startsWith(hooksDir + '/') && targetPath !== hooksDir) {
        // Should never happen with server-generated id, but defense in depth
        db.delete(hookDefinitions).where(eq(hookDefinitions.id, id)).run()
        throw new HTTPException(500, { message: 'computed script path escapes hooks directory' })
      }

      try {
        mkdirSync(hooksDir, { recursive: true })
        // Atomic write: write to tmp file + rename (avoids partial-write race)
        const tmpPath = resolve(hooksDir, `custom-${id}.sh.tmp`)
        writeFileSync(tmpPath, body.payloadTemplate, { encoding: 'utf-8', mode: 0o755 })
        renameSync(tmpPath, targetPath)
        scriptPath = targetPath
      } catch (err) {
        // Rollback DB insert on disk failure
        db.delete(hookDefinitions).where(eq(hookDefinitions.id, id)).run()
        throw new HTTPException(500, {
          message: `script deploy failed: ${err instanceof Error ? err.message : String(err)}`,
        })
      }
    }

    const row = db.select().from(hookDefinitions).where(eq(hookDefinitions.id, id)).get()
    if (!row) throw new HTTPException(500, { message: 'created hook definition not retrievable' })
    const response = { ...toDefinition(row), ...(scriptPath ? { scriptPath } : {}) }
    return ok(c, response, 201)
  })

  // ── PUT /api/hooks/:id ─────────────────────────────────────────────────
  app.put('/api/hooks/:id', auth, limit, validateRequest('json', HookUpdate), (c) => {
    const { id } = c.req.param()
    const update = getValidated<HookUpdateT>(c, 'json')
    const db = c.get('db')

    if (update.kind === 'definition') {
      const existing = db.select().from(hookDefinitions).where(eq(hookDefinitions.id, id)).get()
      if (!existing) throw new HTTPException(404, { message: `hook definition '${id}' not found` })
      if (existing.isBuiltin) {
        throw new HTTPException(403, { message: 'cannot modify a built-in hook definition' })
      }
      const set: Partial<typeof hookDefinitions.$inferInsert> = {}
      if (update.name !== undefined) set.name = update.name
      if (update.description !== undefined) set.description = update.description
      if (update.triggerMatcher !== undefined) set.triggerMatcher = update.triggerMatcher
      if (update.executionType !== undefined) set.executionType = update.executionType
      if (update.actionType !== undefined) set.actionType = update.actionType
      if (update.conditionSchema !== undefined) set.conditionSchema = update.conditionSchema
      if (update.payloadTemplate !== undefined) set.payloadTemplate = update.payloadTemplate
      if (Object.keys(set).length > 0) {
        db.update(hookDefinitions).set(set).where(eq(hookDefinitions.id, id)).run()
      }
      const row = db.select().from(hookDefinitions).where(eq(hookDefinitions.id, id)).get()
      if (!row) throw new HTTPException(500, { message: 'updated definition vanished' })
      return ok(c, toDefinition(row))
    }

    // kind === 'instance'
    const existing = db.select().from(hookInstances).where(eq(hookInstances.id, id)).get()
    if (!existing) throw new HTTPException(404, { message: `hook instance '${id}' not found` })
    const set: Partial<typeof hookInstances.$inferInsert> = {}
    if (update.scope !== undefined) set.scope = update.scope
    if (update.projectPath !== undefined) set.projectPath = update.projectPath
    if (update.enabled !== undefined) set.enabled = update.enabled
    if (update.overrides !== undefined) set.overrides = update.overrides
    if (Object.keys(set).length > 0) {
      db.update(hookInstances).set(set).where(eq(hookInstances.id, id)).run()
    }
    const row = db.select().from(hookInstances).where(eq(hookInstances.id, id)).get()
    if (!row) throw new HTTPException(500, { message: 'updated instance vanished' })
    return ok(c, toInstance(row))
  })

  // ── GET /api/hooks/drift ──────────────────────────────────────────────
  // Sprint 9 T9-1 — Compare DB hook_instances vs settings.json hooks field.
  //
  // Scope note: dispatch uses global|project. Settings reader uses user|project.
  // 'global' → translated to 'user' (canonical alias). DB scope column = 'global'.
  //
  // Composite match key: triggerEvent + matcher + derived script path.
  // Derived script path = ~/.ccm/hooks/<triggerEvent>.sh (per hook-templates.ts).
  //
  // Malformed settings.json → 422 (user-fixable parse error, not server bug).
  const DriftQuery = z.object({
    scope: z.enum(['global', 'project']).default('global'),
  })
  app.get('/api/hooks/drift', auth, limit, validateRequest('query', DriftQuery), async (c) => {
    const { scope } = getValidated<{ scope: 'global' | 'project' }>(c, 'query')
    const db = c.get('db')
    const readerScope = scope === 'global' ? 'user' : 'project'

    // 1. DB side: load instances + join definitions for triggerEvent
    const dbInstances = loadDbHookEntries(db, scope)

    // 2. File side: parse settings.json hooks field
    let fileEntries: SettingsHookEntry[]
    try {
      const settings = await readSettingsJson(readerScope, ioOpts())
      fileEntries = parseFileHooks(settings.known['hooks'])
    } catch (err) {
      if (err instanceof SettingsParseError) {
        throw new HTTPException(422, { message: `settings.json parse error: ${err.message}` })
      }
      throw err
    }

    // 3. Compute drift
    const drift = computeDrift(dbInstances, fileEntries)
    return ok(c, drift)
  })

  // ── POST /api/hooks/sync ──────────────────────────────────────────────
  // Sprint 9 T9-3 — Synchronize DB hook_instances ↔ settings.json.
  //
  // db-to-file: writes DB state to settings.json (unknown keys preserved via writer).
  //             Writer auto-creates backup (.settings-backups/<scope>-<ts>.json).
  // file-to-db: reads settings.json, rebuilds hook_instances rows.
  //             Backs up ccm.db row-equivalent: deletes all scope instances + reinserts.
  //
  // NOTE: file-to-db re-runs = idempotent in result but NOT no-op in side-effects
  // (delete+reinsert each run). Content-equality short-circuit deferred to v2.
  const SyncBody = z.object({
    scope: z.enum(['global', 'project']).default('global'),
    direction: z.enum(['db-to-file', 'file-to-db']),
  })
  app.post('/api/hooks/sync', auth, limit, validateRequest('json', SyncBody), async (c) => {
    const { scope, direction } = getValidated<{
      scope: 'global' | 'project'
      direction: 'db-to-file' | 'file-to-db'
    }>(c, 'json')
    const db = c.get('db')
    const readerScope = scope === 'global' ? 'user' : 'project'

    let settingsJsonPath: string
    let updated = 0
    let deleted = 0
    let backupPath: string | undefined

    if (direction === 'db-to-file') {
      // Build hooks object from DB state
      const dbInstances = loadDbHookEntries(db, scope)
      const hooksObj = buildHooksObject(dbInstances)

      // Write using unknown-keys-safe writer — backup is automatic
      const result = await writeSettingsJson(readerScope, { known: { hooks: hooksObj } }, ioOpts())
      settingsJsonPath = result.path
      if (result.backupPath) backupPath = result.backupPath
      updated = dbInstances.length
    } else {
      // file-to-db: parse settings.json, rebuild hook_instances
      let fileEntries: SettingsHookEntry[]
      let settingsPath: string
      try {
        const settings = await readSettingsJson(readerScope, ioOpts())
        settingsPath = settings.path
        fileEntries = parseFileHooks(settings.known['hooks'])
      } catch (err) {
        if (err instanceof SettingsParseError) {
          throw new HTTPException(422, { message: `settings.json parse error: ${err.message}` })
        }
        throw err
      }
      settingsJsonPath = settingsPath

      // Delete existing hook_instances for scope, insert from file
      const existing = db
        .select({ id: hookInstances.id })
        .from(hookInstances)
        .where(eq(hookInstances.scope, scope))
        .all()
      deleted = existing.length
      for (const inst of existing) {
        db.delete(hookInstances).where(eq(hookInstances.id, inst.id)).run()
      }

      // Insert new instances from file (upsert definitions too)
      const now = Date.now()
      for (const entry of fileEntries) {
        // Ensure a definition exists for this triggerEvent
        const defId = `hd_file_${entry.triggerEvent}`
        db.insert(hookDefinitions)
          .values({
            id: defId,
            name: `${entry.triggerEvent} (from file)`,
            triggerEvent: entry.triggerEvent,
            executionType: 'script',
            actionType: 'observe',
            isBuiltin: true,
            createdAt: now,
          })
          .onConflictDoNothing()
          .run()

        db.insert(hookInstances)
          .values({
            id: `hi_${crypto.randomUUID()}`,
            definitionId: defId,
            scope,
            enabled: true,
            installedAt: now,
          })
          .run()
        updated++
      }
    }

    return ok(c, {
      direction,
      scope,
      updated,
      deleted,
      settingsJsonPath,
      ...(backupPath ? { backupPath } : {}),
    })
  })

  // ── POST /api/hooks/validate ──────────────────────────────────────────
  // Sprint 10 T10-4 — static script validation (bash -n, NO execution).
  //
  // SECURITY: ONLY `bash -n` (parse-only flag). Any execute capability is
  // EXPLICITLY PROHIBITED here — deferred to Sprint 14 Docker sandbox.
  //
  // Script size: max 100KB enforced by Zod (not body-limit to give clear 422).
  const ValidateBody = z.object({
    script: z
      .string()
      .max(100 * 1024, 'script exceeds 100KB limit')
      .optional(),
    matcher: z.string().max(4096).optional(),
    execType: z.enum(['script', 'prompt', 'agent']).optional(),
  })
  app.post('/api/hooks/validate', auth, limit, validateRequest('json', ValidateBody), async (c) => {
    const { script, matcher } = getValidated<z.infer<typeof ValidateBody>>(c, 'json')

    const issues: ValidateIssue[] = []

    // 1. Script: bash -n (parse-only, NO execution)
    if (script !== undefined) {
      const scriptIssues = await validateScript(script)
      issues.push(...scriptIssues)
    }

    // 2. Matcher: regex validity
    if (matcher !== undefined && matcher.length > 0) {
      const matcherIssues = validateMatcher(matcher)
      issues.push(...matcherIssues)
    }

    const ok_ = !issues.some((i) => i.severity === 'error')
    return ok(c, { ok: ok_, issues })
  })

  // ── DELETE /api/hooks/:id ──────────────────────────────────────────────
  app.delete('/api/hooks/:id', auth, limit, validateRequest('query', HookDeleteQuery), (c) => {
    const { id } = c.req.param()
    const { kind } = getValidated<{ kind: 'definition' | 'instance' }>(c, 'query')
    const db = c.get('db')

    if (kind === 'definition') {
      const existing = db.select().from(hookDefinitions).where(eq(hookDefinitions.id, id)).get()
      if (!existing) throw new HTTPException(404, { message: `hook definition '${id}' not found` })
      if (existing.isBuiltin) {
        throw new HTTPException(403, { message: 'cannot delete a built-in hook definition' })
      }
      // FK cascade clears child instances per schema definition.
      db.delete(hookDefinitions).where(eq(hookDefinitions.id, id)).run()
    } else {
      const existing = db.select().from(hookInstances).where(eq(hookInstances.id, id)).get()
      if (!existing) throw new HTTPException(404, { message: `hook instance '${id}' not found` })
      db.delete(hookInstances).where(eq(hookInstances.id, id)).run()
    }
    return c.body(null, 204)
  })
}

// ─── drift + sync helpers ──────────────────────────────────────────────────

/** A hook entry as parsed from settings.json hooks field */
export interface SettingsHookEntry {
  triggerEvent: string
  matcher: string
  command: string
}

/** A DB hook instance enriched with its definition's triggerEvent */
export interface DbHookEntry {
  instance: typeof hookInstances.$inferSelect
  definition: typeof hookDefinitions.$inferSelect
  /** Derived script path: ~/.ccm/hooks/<triggerEvent>.sh */
  derivedCommand: string
}

function loadDbHookEntries(db: CcmDb, scope: string): DbHookEntry[] {
  const instances = db.select().from(hookInstances).where(eq(hookInstances.scope, scope)).all()
  const result: DbHookEntry[] = []
  for (const inst of instances) {
    const def = db
      .select()
      .from(hookDefinitions)
      .where(eq(hookDefinitions.id, inst.definitionId))
      .get()
    if (!def) continue
    const derivedCommand = join(homedir(), '.ccm', 'hooks', `${def.triggerEvent}.sh`)
    result.push({ instance: inst, definition: def, derivedCommand })
  }
  return result
}

function parseFileHooks(hooksRaw: unknown): SettingsHookEntry[] {
  if (!hooksRaw || typeof hooksRaw !== 'object' || Array.isArray(hooksRaw)) return []
  const entries: SettingsHookEntry[] = []
  for (const [event, outerArr] of Object.entries(hooksRaw as Record<string, unknown>)) {
    if (!Array.isArray(outerArr)) continue
    for (const outer of outerArr) {
      if (typeof outer !== 'object' || outer === null) continue
      const o = outer as Record<string, unknown>
      const matcher = typeof o['matcher'] === 'string' ? o['matcher'] : '.*'
      if (!Array.isArray(o['hooks'])) continue
      for (const inner of o['hooks']) {
        if (typeof inner !== 'object' || inner === null) continue
        const i = inner as Record<string, unknown>
        if (typeof i['command'] === 'string') {
          entries.push({ triggerEvent: event, matcher, command: i['command'] })
        }
      }
    }
  }
  return entries
}

function buildHooksObject(dbEntries: DbHookEntry[]): Record<string, unknown> {
  const obj: Record<
    string,
    { matcher: string; hooks: { type: string; command: string; __ccm: boolean }[] }[]
  > = {}
  for (const entry of dbEntries) {
    const event = entry.definition.triggerEvent
    if (!obj[event]) obj[event] = []
    obj[event]!.push({
      matcher: '.*',
      hooks: [{ type: 'command', command: entry.derivedCommand, __ccm: true }],
    })
  }
  return obj
}

export interface DriftResult {
  inSync: boolean
  inDb: ReturnType<typeof toInstance>[]
  inFile: SettingsHookEntry[]
  inBoth: { db: ReturnType<typeof toInstance>; file: SettingsHookEntry }[]
  onlyInDb: ReturnType<typeof toInstance>[]
  onlyInFile: SettingsHookEntry[]
}

function computeDrift(dbEntries: DbHookEntry[], fileEntries: SettingsHookEntry[]): DriftResult {
  const dbMap = new Map<string, DbHookEntry>()
  for (const e of dbEntries) {
    const key = `${e.definition.triggerEvent}|${e.derivedCommand}`
    dbMap.set(key, e)
  }

  const inBoth: DriftResult['inBoth'] = []
  const onlyInFile: SettingsHookEntry[] = []
  const matchedDbKeys = new Set<string>()

  for (const fe of fileEntries) {
    const key = `${fe.triggerEvent}|${fe.command}`
    if (dbMap.has(key)) {
      const de = dbMap.get(key)!
      inBoth.push({ db: toInstance(de.instance), file: fe })
      matchedDbKeys.add(key)
    } else {
      onlyInFile.push(fe)
    }
  }

  const onlyInDb = dbEntries
    .filter((e) => !matchedDbKeys.has(`${e.definition.triggerEvent}|${e.derivedCommand}`))
    .map((e) => toInstance(e.instance))

  return {
    inSync: onlyInDb.length === 0 && onlyInFile.length === 0,
    inDb: dbEntries.map((e) => toInstance(e.instance)),
    inFile: fileEntries,
    inBoth,
    onlyInDb,
    onlyInFile,
  }
}

// ─── helpers ──────────────────────────────────────────────────────────────

function toDefinition(row: typeof hookDefinitions.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? undefined,
    triggerEvent: row.triggerEvent,
    triggerMatcher: row.triggerMatcher ?? undefined,
    executionType: row.executionType,
    actionType: row.actionType,
    conditionSchema: row.conditionSchema,
    payloadTemplate: row.payloadTemplate ?? undefined,
    isBuiltin: row.isBuiltin,
    createdAt: row.createdAt,
  }
}

function toInstance(row: typeof hookInstances.$inferSelect) {
  return {
    id: row.id,
    definitionId: row.definitionId,
    scope: row.scope,
    projectPath: row.projectPath ?? undefined,
    enabled: row.enabled,
    overrides: row.overrides,
    installedAt: row.installedAt,
  }
}

// ─── validate helpers (Sprint 10 T10-4) ──────────────────────────────────────

export interface ValidateIssue {
  kind: 'syntax' | 'matcher' | 'security'
  severity: 'error' | 'warning'
  line?: number
  col?: number
  message: string
}

/** Dangerous shell patterns → security warning (not error — allow but flag). */
const DANGEROUS_PATTERNS: Array<{ re: RegExp; message: string }> = [
  { re: /rm\s+-rf\s+\//, message: 'potentially destructive: rm -rf /' },
  { re: /\bsudo\b/, message: 'uses sudo — may require elevated privileges' },
  { re: />\s*\/dev\/sd[a-z]/, message: 'writes directly to block device (/dev/sd*)' },
]

/**
 * Run `bash -n` (parse-only, NO execution) on the script.
 *
 * SECURITY CONTRACT:
 *   - ONLY `-n` flag used. This flag performs syntax checking only; it
 *     prevents ALL execution, including subshell expansions in most contexts.
 *   - Tmp file written to OS tmpdir, mode 0600, deleted in finally.
 *   - 5s timeout on the bash process.
 *   - This function MUST NOT be modified to remove the -n flag or add -c.
 */
export async function validateScript(script: string): Promise<ValidateIssue[]> {
  const issues: ValidateIssue[] = []

  // Security pattern scan (warn, not error)
  for (const { re, message } of DANGEROUS_PATTERNS) {
    if (re.test(script)) {
      issues.push({ kind: 'security', severity: 'warning', message })
    }
  }

  // Empty script → valid (no syntax to check)
  if (script.trim() === '') return issues

  const tmpPath = join(tmpdir(), `ccm-validate-${randomUUID()}.sh`)
  try {
    writeFileSync(tmpPath, script, { encoding: 'utf-8', mode: 0o600 })

    // bash -n: PARSE ONLY. -n flag = "Read commands but do not execute them."
    const proc = Bun.spawnSync(['bash', '-n', tmpPath], {
      stdout: 'pipe',
      stderr: 'pipe',
      timeout: 5000, // 5s defense in depth
    })

    if (proc.exitCode !== 0) {
      const stderr = proc.stderr.toString('utf-8')
      const syntaxIssues = parseBashNStderr(stderr)
      issues.push(...syntaxIssues)
    }
  } finally {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath)
    } catch {
      /* ignore */
    }
  }

  return issues
}

/**
 * Parse `bash -n` stderr into ValidateIssue[].
 * Format: `<filename>: line N: <message>`
 * Also handles: `<filename>: line N: unexpected EOF ...`
 */
export function parseBashNStderr(stderr: string): ValidateIssue[] {
  const issues: ValidateIssue[] = []
  for (const raw of stderr.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    // Pattern: <anything>: line <N>: <message>
    const m = line.match(/^[^:]+: line (\d+): (.+)$/)
    if (m) {
      issues.push({
        kind: 'syntax',
        severity: 'error',
        line: parseInt(m[1]!, 10),
        message: m[2]!,
      })
    } else if (line.length > 0) {
      // Non-matching stderr line (e.g., continuation messages)
      issues.push({ kind: 'syntax', severity: 'error', message: line })
    }
  }
  return issues
}

/**
 * Validate a regex matcher string.
 * Returns empty array if valid, error issue if SyntaxError.
 */
export function validateMatcher(matcher: string): ValidateIssue[] {
  try {
    new RegExp(matcher)
    return []
  } catch (err) {
    return [
      {
        kind: 'matcher',
        severity: 'error',
        message: err instanceof Error ? err.message : 'invalid regular expression',
      },
    ]
  }
}
