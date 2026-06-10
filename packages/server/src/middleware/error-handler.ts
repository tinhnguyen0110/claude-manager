// Error-handler — Sprint 4 / T20.
// Maps thrown errors to the canonical CCM error envelope per Gate 1
// (`{success: false, error: {code, message, fieldErrors?}}`). Wired via
// Hono's `app.onError(handler)` rather than as middleware so it captures
// exceptions thrown anywhere in the request pipeline (incl. routes).

import type { Context, ErrorHandler } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { SettingsParseError } from '../settings/reader.js'
import { SettingsValidationError, SettingsWriteError } from '../settings/writer.js'
import type { CcmLogger } from '../logging.js'

interface MappedError {
  status: 400 | 401 | 403 | 404 | 413 | 422 | 429 | 500
  code: string
  message: string
  fieldErrors?: Array<{ path: (string | number)[]; message: string; code?: string }>
}

function mapError(err: unknown): MappedError {
  if (err instanceof SettingsValidationError) {
    // If any individual field error is `unsafe_key`, surface that as the
    // envelope-level code so callers can distinguish prototype-pollution
    // from ordinary validation failures (mirrors the equivalent fork below
    // for SettingsParseError). The `fieldErrors` array is still returned
    // so UIs can highlight the offending path.
    const isUnsafe = err.fieldErrors.some((fe) => fe.code === 'unsafe_key')
    return {
      status: 422,
      code: isUnsafe ? 'unsafe_key' : 'validation_failed',
      message: err.message,
      fieldErrors: err.fieldErrors,
    }
  }
  if (err instanceof SettingsParseError) {
    return {
      status: 422,
      code: err.code === 'unsafe_key' ? 'unsafe_key' : 'validation_failed',
      message: err.message,
    }
  }
  if (err instanceof SettingsWriteError) {
    return { status: 500, code: 'internal', message: err.message }
  }
  if (err instanceof HTTPException) {
    // Hono raises HTTPException for 4xx/5xx shortcuts (e.g. body-limit 413).
    const status = err.status as MappedError['status']
    return {
      status,
      code: codeFromStatus(status),
      message: err.message || codeFromStatus(status),
    }
  }
  // Unknown error → 500. Never leak the raw message to clients in prod.
  return {
    status: 500,
    code: 'internal',
    message: process.env['NODE_ENV'] === 'production' ? 'internal server error' : String(err),
  }
}

function codeFromStatus(status: number): string {
  switch (status) {
    case 400:
      return 'bad_request'
    case 401:
      return 'unauthorized'
    case 403:
      return 'forbidden'
    case 404:
      return 'not_found'
    case 413:
      return 'payload_too_large'
    case 422:
      return 'validation_failed'
    case 429:
      return 'rate_limited'
    default:
      return 'internal'
  }
}

export function errorHandler(fallbackLogger: CcmLogger): ErrorHandler {
  return (err: Error, c: Context) => {
    const mapped = mapError(err)
    const logger = c.get('logger') ?? fallbackLogger
    if (mapped.status >= 500) {
      logger.error(
        {
          err,
          code: mapped.code,
          path: c.req.path,
          method: c.req.method,
        },
        'unhandled error',
      )
    } else {
      logger.warn(
        { code: mapped.code, status: mapped.status, path: c.req.path },
        'request rejected',
      )
    }
    return c.json(
      {
        success: false as const,
        error: {
          code: mapped.code,
          message: mapped.message,
          ...(mapped.fieldErrors !== undefined ? { fieldErrors: mapped.fieldErrors } : {}),
        },
      },
      mapped.status,
    )
  }
}
