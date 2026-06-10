/**
 * Sprint 27 T27-2 — Prompt template interpolation.
 *
 * Replaces ${path.to.field} references with values from a context object.
 * Uses dot-notation path lookup (same as rules/evaluator.ts getField).
 *
 * Security:
 *   - Prototype pollution: path traversal into __proto__, constructor, prototype
 *     is blocked — we walk own-properties only via Object.hasOwn check.
 *   - Missing paths → empty string (no throw, no undefined leakage).
 */

/**
 * Interpolate ${path} references in a template string.
 *
 * @param template - String with ${path.to.field} placeholders
 * @param context  - Context object; fields accessed via dot-notation
 * @returns Interpolated string; missing paths become empty string
 */
export function interpolate(template: string, context: Record<string, unknown>): string {
  return template.replace(/\$\{([^}]+)\}/g, (_, expr: string) => {
    const path = expr.trim()
    if (!path) return ''
    const val = safeGet(context, path)
    return val == null ? '' : String(val)
  })
}

/**
 * Safe dot-notation field access.
 * Walks own-properties only — blocks access to __proto__, constructor, prototype.
 */
function safeGet(obj: Record<string, unknown>, path: string): unknown {
  const BLOCKED = new Set(['__proto__', 'constructor', 'prototype'])
  const parts = path.split('.')
  let cur: unknown = obj
  for (const part of parts) {
    if (BLOCKED.has(part)) return undefined // prototype pollution guard
    if (typeof cur !== 'object' || cur === null) return undefined
    if (!Object.hasOwn(cur as object, part)) return undefined
    cur = (cur as Record<string, unknown>)[part]
  }
  return cur
}
