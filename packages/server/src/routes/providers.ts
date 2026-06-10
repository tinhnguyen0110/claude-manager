// Provider profile routes — Sprint 4 / T22.
// Sprint 50D: encryption removed. Single-user dev tool on loopback — if attacker
// has filesystem access, secrets are already exposed via ~/.claude/settings.json
// + process env. AES-256-GCM at DB rest was theatre. Plain text now; round-trip
// migration of legacy `gcm:v1:...` rows runs on first read in toProfile().
// See DECISIONS.md 2026-05-05.

import type { Context, Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { eq } from 'drizzle-orm'
import {
  ProviderListQuery,
  ProviderProfileCreate,
  ProviderProfileUpdate,
  type ProviderProfileCreate as ProviderProfileCreateT,
  type ProviderProfileUpdate as ProviderProfileUpdateT,
} from '@ccm/contracts'
import { providerProfiles } from '../db/schema.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'
import { writeSettingsJson } from '../settings/writer.js'
import type { SettingsScope } from '../settings/reader.js'

export interface ProviderMountOpts {
  /** Override home for settings.json writes (test isolation). */
  home?: string
  /** Override cwd for settings.json writes (test isolation). */
  cwd?: string
}

function ok<T>(c: Context, data: T, status: 200 | 201 = 200) {
  return c.json({ success: true as const, data }, status)
}

function toProfile(row: typeof providerProfiles.$inferSelect) {
  // Sprint 50D: legacy `gcm:v1:...` rows are unrecoverable (master key gone).
  // Surface as empty string so UI prompts user to re-enter. The pre-50D
  // ciphertext bytes are useless without the key — no information loss.
  const rawAuth = row.authValue
  const authValue = rawAuth && rawAuth.startsWith('gcm:') ? '' : (rawAuth ?? '')

  return {
    id: row.id,
    name: row.name,
    providerType: row.providerType,
    baseUrl: row.baseUrl ?? undefined,
    authType: row.authType ?? 'none',
    authValue,
    modelMappings: row.modelMappings ?? { sonnet: '', opus: '', haiku: '' },
    extraEnv: row.extraEnv ?? undefined,
    isActive: row.isActive,
    scope: row.scope,
    projectPath: row.projectPath ?? undefined,
    createdAt: row.createdAt,
  }
}

/** Build settings ioOpts from mount opts. */
function ioOpts(opts: ProviderMountOpts): { home?: string; cwd?: string } {
  const out: { home?: string; cwd?: string } = {}
  if (opts.home !== undefined) out.home = opts.home
  if (opts.cwd !== undefined) out.cwd = opts.cwd
  return out
}

/**
 * Build settings.json env map from an activated provider profile.
 */
function computeActivationEnv(
  profile: typeof providerProfiles.$inferSelect,
  authValue: string | null,
): Record<string, string> {
  const env: Record<string, string> = {}

  switch (profile.providerType) {
    case 'anthropic':
      if (authValue) env['ANTHROPIC_API_KEY'] = authValue
      if (profile.baseUrl) env['ANTHROPIC_BASE_URL'] = profile.baseUrl
      break
    case 'bedrock':
      if (authValue) env['AWS_BEARER_TOKEN_BEDROCK'] = authValue
      break
    case 'vertex':
      if (authValue) env['ANTHROPIC_API_KEY'] = authValue
      if (profile.baseUrl) env['ANTHROPIC_BASE_URL'] = profile.baseUrl
      break
    case 'custom':
      // Custom / MiniMax / OpenRouter / proxy: baseUrl as ANTHROPIC_BASE_URL,
      // auth as ANTHROPIC_AUTH_TOKEN
      if (authValue) env['ANTHROPIC_AUTH_TOKEN'] = authValue
      if (profile.baseUrl) env['ANTHROPIC_BASE_URL'] = profile.baseUrl
      break
    default:
      // foundry or unknown: best-effort passthrough
      if (authValue) env['ANTHROPIC_API_KEY'] = authValue
      break
  }

  // Sprint 50A — propagate modelMappings to ANTHROPIC_DEFAULT_*_MODEL env vars.
  // This is what makes a custom proxy (LiteLLM / OpenRouter / corp gateway)
  // map alias requests like "haiku"/"sonnet"/"opus" to the proxy's actual
  // model IDs (e.g. gpt-5.3-codex, gpt-5.4). Without this, Claude Code would
  // still send the alias name and the proxy may not understand.
  if (profile.modelMappings && typeof profile.modelMappings === 'object') {
    const mm = profile.modelMappings as Record<string, unknown>
    if (typeof mm['haiku'] === 'string') env['ANTHROPIC_DEFAULT_HAIKU_MODEL'] = mm['haiku']
    if (typeof mm['sonnet'] === 'string') env['ANTHROPIC_DEFAULT_SONNET_MODEL'] = mm['sonnet']
    if (typeof mm['opus'] === 'string') env['ANTHROPIC_DEFAULT_OPUS_MODEL'] = mm['opus']
  }

  // Merge extraEnv (user-supplied additional env vars)
  if (profile.extraEnv) {
    for (const [k, v] of Object.entries(profile.extraEnv)) {
      if (typeof v === 'string') env[k] = v
    }
  }

  return env
}

export function mountProviderRoutes(app: Hono, opts: ProviderMountOpts = {}): void {
  const auth = bearerAuth()
  const limit = rateLimit()

  app.get('/api/providers', auth, limit, validateRequest('query', ProviderListQuery), (c) => {
    const q = getValidated<{ scope?: 'global' | 'project' }>(c, 'query')
    const db = c.get('db')
    const rows = q.scope
      ? db.select().from(providerProfiles).where(eq(providerProfiles.scope, q.scope)).all()
      : db.select().from(providerProfiles).all()
    return ok(c, rows.map(toProfile))
  })

  app.post('/api/providers', auth, limit, validateRequest('json', ProviderProfileCreate), (c) => {
    const body = getValidated<ProviderProfileCreateT>(c, 'json')
    const db = c.get('db')
    const id = `prov_${crypto.randomUUID()}`
    db.insert(providerProfiles)
      .values({
        id,
        name: body.name,
        providerType: body.providerType,
        baseUrl: body.baseUrl ?? null,
        authType: body.authType,
        authValue: body.authValue ?? null,
        modelMappings: body.modelMappings,
        extraEnv: body.extraEnv ?? null,
        isActive: false,
        scope: body.scope,
        projectPath: body.projectPath ?? null,
        createdAt: Date.now(),
      })
      .run()
    const row = db.select().from(providerProfiles).where(eq(providerProfiles.id, id)).get()
    if (!row) throw new HTTPException(500, { message: 'created profile not retrievable' })
    return ok(c, toProfile(row), 201)
  })

  app.put(
    '/api/providers/:id',
    auth,
    limit,
    validateRequest('json', ProviderProfileUpdate),
    (c) => {
      const { id } = c.req.param()
      const body = getValidated<ProviderProfileUpdateT>(c, 'json')
      const db = c.get('db')
      const existing = db.select().from(providerProfiles).where(eq(providerProfiles.id, id)).get()
      if (!existing) throw new HTTPException(404, { message: `provider '${id}' not found` })

      const set: Partial<typeof providerProfiles.$inferInsert> = {}
      if (body.name !== undefined) set.name = body.name
      if (body.baseUrl !== undefined) set.baseUrl = body.baseUrl
      if (body.authType !== undefined) set.authType = body.authType
      if (body.authValue !== undefined) {
        set.authValue = body.authValue ? body.authValue : null
      }
      if (body.modelMappings !== undefined) {
        set.modelMappings = {
          sonnet: body.modelMappings.sonnet ?? existing.modelMappings?.sonnet ?? '',
          opus: body.modelMappings.opus ?? existing.modelMappings?.opus ?? '',
          haiku: body.modelMappings.haiku ?? existing.modelMappings?.haiku ?? '',
        }
      }
      if (body.extraEnv !== undefined) set.extraEnv = body.extraEnv
      if (body.scope !== undefined) set.scope = body.scope
      if (body.projectPath !== undefined) set.projectPath = body.projectPath
      if (Object.keys(set).length > 0) {
        db.update(providerProfiles).set(set).where(eq(providerProfiles.id, id)).run()
      }
      const row = db.select().from(providerProfiles).where(eq(providerProfiles.id, id)).get()
      if (!row) throw new HTTPException(500, { message: 'updated profile vanished' })
      return ok(c, toProfile(row))
    },
  )

  app.delete('/api/providers/:id', auth, limit, (c) => {
    const { id } = c.req.param()
    const db = c.get('db')
    const existing = db.select().from(providerProfiles).where(eq(providerProfiles.id, id)).get()
    if (!existing) throw new HTTPException(404, { message: `provider '${id}' not found` })
    if (existing.isActive) {
      throw new HTTPException(403, {
        message: 'cannot delete the active provider profile — activate another first',
      })
    }
    db.delete(providerProfiles).where(eq(providerProfiles.id, id)).run()
    return c.body(null, 204)
  })

  app.post('/api/providers/:id/activate', auth, limit, async (c) => {
    const { id } = c.req.param()
    const db = c.get('db')
    const target = db.select().from(providerProfiles).where(eq(providerProfiles.id, id)).get()
    if (!target) throw new HTTPException(404, { message: `provider '${id}' not found` })

    // Deactivate all other profiles in the same scope; activate the target.
    db.update(providerProfiles)
      .set({ isActive: false })
      .where(eq(providerProfiles.scope, target.scope))
      .run()
    db.update(providerProfiles).set({ isActive: true }).where(eq(providerProfiles.id, id)).run()

    const row = db.select().from(providerProfiles).where(eq(providerProfiles.id, id)).get()
    if (!row) throw new HTTPException(500, { message: 'activated profile vanished' })

    // Sprint 50D: auth_value is plain text, no decrypt step. Legacy `gcm:` rows
    // surface as empty (lost) — user must re-enter via UI.
    let settingsPath: string | null = null
    try {
      const rawAuth = row.authValue
      const authValue = rawAuth && rawAuth.startsWith('gcm:') ? null : (rawAuth ?? null)
      const envMap = computeActivationEnv(row, authValue)

      if (Object.keys(envMap).length > 0) {
        const scope = (row.scope === 'global' ? 'user' : row.scope) as SettingsScope
        const settingsResult = await writeSettingsJson(
          scope,
          { known: { env: envMap } },
          ioOpts(opts),
        )
        settingsPath = settingsResult.path
      }
    } catch (err) {
      // Settings write failure is non-fatal for the DB activate — log and warn
      return ok(c, {
        profile: toProfile(row),
        settingsPath: null,
        warning: `DB activated but settings.json write failed: ${err instanceof Error ? err.message : String(err)}`,
      })
    }

    return ok(c, {
      profile: toProfile(row),
      settingsPath,
      warning: 'Restart Claude Code to pick up new provider credentials',
    })
  })
}
