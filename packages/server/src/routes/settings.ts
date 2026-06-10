// Settings routes — Sprint 4 / T22.
// GET / PUT settings.json via the Sprint 3 reader+writer (ADR-007 safe).

import type { Context, Hono } from 'hono'
import {
  SettingsScopeQuery,
  SettingsUpdate,
  type SettingsUpdate as SettingsUpdateT,
} from '@ccm/contracts'
import { readSettingsJson, type SettingsScope } from '../settings/reader.js'
import {
  writeSettingsJson,
  type SettingsUpdate as WriterSettingsUpdate,
} from '../settings/writer.js'
import { validateEnvFields } from '../settings/env-validator.js'
import { bearerAuth } from '../middleware/auth.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { getValidated, validateRequest } from '../middleware/validate.js'
import { HTTPException } from 'hono/http-exception'

interface MountSettingsOpts {
  /** Override CWD (test isolation). Defaults to `process.cwd()` at request time. */
  cwd?: string
  /** Override home (test isolation). */
  home?: string
}

function ok<T>(c: Context, data: T) {
  return c.json({ success: true as const, data })
}

export function mountSettingsRoutes(app: Hono, opts: MountSettingsOpts = {}): void {
  const auth = bearerAuth()
  const limit = rateLimit()

  // exactOptionalPropertyTypes: build the io-options object inline, omitting
  // properties whose values are undefined rather than passing them through.
  const ioOpts = (): { cwd?: string; home?: string } => {
    const out: { cwd?: string; home?: string } = {}
    if (opts.cwd !== undefined) out.cwd = opts.cwd
    if (opts.home !== undefined) out.home = opts.home
    return out
  }

  app.get('/api/settings', auth, limit, validateRequest('query', SettingsScopeQuery), async (c) => {
    const { scope } = getValidated<{ scope: SettingsScope }>(c, 'query')
    const result = await readSettingsJson(scope, ioOpts())
    return ok(c, {
      scope: result.scope,
      path: result.path,
      known: result.known,
      unknownFields: result.unknown,
      updatedAt: result.fileExists ? Date.now() : undefined,
    })
  })

  app.put(
    '/api/settings',
    auth,
    limit,
    validateRequest('query', SettingsScopeQuery),
    validateRequest('json', SettingsUpdate),
    async (c) => {
      const { scope } = getValidated<{ scope: SettingsScope }>(c, 'query')
      const update = getValidated<SettingsUpdateT>(c, 'json')

      // Sprint 12 T12-2: reject empty body (defensive case from dispatch)
      const hasKnown = update.known !== undefined && Object.keys(update.known).length > 0
      const hasUnknown =
        update.unknownFields !== undefined && Object.keys(update.unknownFields).length > 0
      if (!hasKnown && !hasUnknown) {
        throw new HTTPException(422, {
          message: 'Empty body — provide known or unknownFields to update',
        })
      }

      // Sprint 12 T12-2: per-field type validation for env.* before writing.
      // Wrap in try/catch — validator must never panic with unhandled exception.
      try {
        const envUpdate = (update.known as Record<string, unknown> | undefined)?.['env']
        if (envUpdate && typeof envUpdate === 'object' && !Array.isArray(envUpdate)) {
          const envErrors = validateEnvFields(envUpdate as Record<string, unknown>)
          if (envErrors.length > 0) {
            throw new HTTPException(422, {
              message: envErrors.map((e) => e.message).join('; '),
            })
          }
        }
      } catch (err) {
        if (err instanceof HTTPException) throw err
        // Unexpected validator error — log and continue (don't block the write)
        c.get('logger' as never)
        throw new HTTPException(500, { message: 'env validation error' })
      }

      const writeUpdate: WriterSettingsUpdate = {}
      if (update.known !== undefined) writeUpdate.known = update.known as Record<string, unknown>
      if (update.unknownFields !== undefined) writeUpdate.unknownFields = update.unknownFields
      await writeSettingsJson(scope, writeUpdate, ioOpts())
      const after = await readSettingsJson(scope, ioOpts())
      return ok(c, {
        scope: after.scope,
        path: after.path,
        known: after.known,
        unknownFields: after.unknown,
        updatedAt: Date.now(),
      })
    },
  )
}
