// @ccm/contracts — OpenAPI 3.1 spec + Zod runtime validators (shared with
// frontend). Schema authoring lives under ./schemas/*. The OpenAPI YAML at
// `packages/contracts/openapi.yaml` is the source of truth; Zod schemas
// mirror it 1:1 (Sprint 2 / T11).

import { z } from 'zod'

export { z }
export * from './schemas/index.js'
export * from './validate.js'

// Backwards-compat alias kept until Sprint 4 refactor — the original Sprint 1
// `HealthResponse` schema is now superseded by `HealthData` (see
// schemas/_envelope.ts) but downstream code may still import this name.
import { HealthData as _HealthData } from './schemas/_envelope.js'
/** @deprecated Use `HealthData` from `@ccm/contracts` instead. */
export const HealthResponse = _HealthData
/** @deprecated Use `HealthData` from `@ccm/contracts` instead. */
export type HealthResponse = z.infer<typeof _HealthData>

/** Path to the canonical OpenAPI 3.1 spec (resolved by consumers via package export). */
export const OPENAPI_SPEC_PATH = 'openapi.yaml' as const
