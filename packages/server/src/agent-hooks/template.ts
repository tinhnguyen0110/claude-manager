/**
 * Sprint 28 T28-2 — Template interpolation re-export.
 *
 * Agent hooks share the same ${path.to.field} template syntax as prompt hooks.
 * Re-export from prompt-hooks/template.ts to keep DRY — one implementation,
 * two consumers.
 */

export { interpolate } from '../prompt-hooks/template.js'
